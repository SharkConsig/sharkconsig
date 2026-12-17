"use client"

import React, { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { motion } from "motion/react"
import { 
  Users, 
  Calendar, 
  AlertTriangle, 
  Clock, 
  Cake,
  Target,
  TrendingUp,
  Trophy,
  Loader2,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Briefcase,
  Laptop,
  Award,
  X,
  Search
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { useAuth } from "@/context/auth-context"
import { supabase } from "@/lib/supabase"
import { cn, formatName } from "@/lib/utils"
import Image from "next/image"
import {
  DashboardCard,
  Gauge,
  formatCurrency,
  RankingNameHoverCard,
  RankingUserAvatar,
  UserRankingGoalStats,
  UserKanbanSummary,
} from "./dashboard-shared"
import { format } from "date-fns"
import { RankingContractsModal, RankingContractModalParams } from "./ranking-contracts-modal"
import { RHMessagingModal } from "@/components/rh/rh-messaging-modal"
import { MessageSquarePlus } from "lucide-react"

interface Interview {
  id: string
  name: string
  phone: string
  date: string
  time: string
  fase: string
  plataforma: string
  area: string
  notes: string
  tipo?: string
}

interface HRMetric {
  title: string
  value: string | number
  description: string
  icon: React.ElementType
  color: string
  bgColor: string
  href?: string
  onClick?: () => void
}

export interface TenureAnniversaryPerson {
  id: string
  name: string
  role: string
  locationType: "Presencial" | "Home Office"
  admissionDate: string
  yearsCompleted: number
}

export interface BirthdayPerson {
  id: string
  name: string
  role: string
  locationType: "Presencial" | "Home Office"
  birthDate: string
  day: number
}

interface InternCollaboration {
  estagiario_id: string
  nome: string
  avatar_url?: string
  supervisor?: string
  totalPaid: number
  countPaid: number
  totalInProcess: number
  countInProcess: number
  totalToday: number
  countToday: number
  isPJ?: boolean
  approvedTicketsCount: number
  operationsPaid?: Record<string, { total: number; count: number }>
  operationsInProcess?: Record<string, { total: number; count: number }>
  operationsToday?: Record<string, { total: number; count: number }>
}

interface RankingItem {
  corretor_id: string
  name: string
  avatar_url?: string
  team: string
  supervisor: string
  totalPaid: number
  totalInProcess: number
  totalToday: number
  countPaid: number
  countInProcess: number
  countToday: number
  approvedTicketsCount?: number
  funcao?: string
  colaboracoes?: {
    propria: {
      totalPaid: number
      countPaid: number
      totalInProcess: number
      countInProcess: number
      totalToday: number
      countToday: number
    }
    estagiarios: InternCollaboration[]
  }
}

interface TicketStats {
  total: number
  notApproved: number
  approved: number
  inNegotiation: number
  aberto: number
  aguardandoOperacional: number
  byStatus: { name: string; value: number; color: string }[]
  byMainStatus: { name: string; value: number; color: string }[]
  byOrigin: { name: string; value: number }[]
  byConvenio: { name: string; value: number }[]
  byBroker: { id: string; name: string; supervisor: string; value: number; approved: number; negotiation: number }[]
}

interface AdminStats {
  monthlyGoal: number
  monthlyProduced: number
  annualGoal: number
  annualProduced: number
  dailyGoal: number
  dailyProduced: number
  inProcessValue: number
  inProcessCount: number
  pendingActionsValue: number
  pendingActionsCount: number
  createdTodayValue: number
  createdTodayCount: number
  createdWeekValue: number
  createdWeekCount: number
  createdMonthValue: number
  createdMonthCount: number
  brokerRankings: RankingItem[]
  ticketStats?: TicketStats
}

const hasRankingActivity = (item: {
  approvedTicketsCount?: number
  totalPaid?: number
  countPaid?: number
  totalInProcess?: number
  countInProcess?: number
  totalToday?: number
  countToday?: number
}) =>
  (item.approvedTicketsCount || 0) > 0 ||
  (item.totalPaid || 0) > 0 ||
  (item.countPaid || 0) > 0 ||
  (item.totalInProcess || 0) > 0 ||
  (item.countInProcess || 0) > 0 ||
  (item.totalToday || 0) > 0 ||
  (item.countToday || 0) > 0

interface HRDashboardProps {
  stats?: AdminStats | null
  isLoading?: boolean
  startDate?: string
  endDate?: string
  setStartDate?: (d: string) => void
  setEndDate?: (d: string) => void
  estagioRankingGroup?: RankingItem | null
  userGoalStatsMap?: Record<string, UserRankingGoalStats>
  kanbanStatsByUser?: Record<string, UserKanbanSummary>
  onRequestUserKanbanStats?: (userId: string) => void
}

interface DBCollaborator {
  id: string
  status?: string | null
  data_admissao?: string | null
  joinDate?: string | null
  data_nascimento?: string | null
  birthDate?: string | null
  local_trabalho?: string | null
  workLocation?: string | null
  cargo?: string | null
  role?: string | null
}

// Helper to parse date parts safely (day, month 1-indexed, year)
const parseDateParts = (dateStr: string | null | undefined): { day: number; month: number; year: number } | null => {
  if (!dateStr) return null
  const cleanStr = dateStr.trim()
  
  if (cleanStr.includes("/")) {
    const parts = cleanStr.split("/")
    if (parts.length >= 3) {
      const day = parseInt(parts[0], 10)
      const month = parseInt(parts[1], 10)
      const year = parseInt(parts[2], 10)
      if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
        return { day, month, year }
      }
    }
  } else if (cleanStr.includes("-")) {
    const parts = cleanStr.split("-")
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        const day = parseInt(parts[2], 10)
        if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
          return { day, month, year }
        }
      } else {
        // DD-MM-YYYY
        const day = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10)
        const year = parseInt(parts[2], 10)
        if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
          return { day, month, year }
        }
      }
    }
  }
  return null
}

// Helper to check if admission date completes 1 or more years in the given month/year
const isTenureAnniversaryInMonth = (admissionDateStr: string | null | undefined, targetMonth: number, targetYear: number): boolean => {
  const parts = parseDateParts(admissionDateStr)
  if (!parts) return false
  // Must be in the same month (1-indexed) and admission year must be at least 1 year prior to current target year
  return parts.month === targetMonth && (targetYear - parts.year) >= 1
}

// Helper to parse birthday month safely (0-indexed)
const getBirthdayMonth = (dateStr: string): number | null => {
  if (!dateStr) return null
  const cleanStr = dateStr.trim()
  
  if (cleanStr.includes("/")) {
    const parts = cleanStr.split("/")
    if (parts.length >= 2) {
      return parseInt(parts[1], 10) - 1
    }
  } else if (cleanStr.includes("-")) {
    const parts = cleanStr.split("-")
    if (parts.length >= 2) {
      if (parts[0].length === 4) {
        return parseInt(parts[1], 10) - 1 // YYYY-MM-DD
      } else {
        return parseInt(parts[1], 10) - 1 // DD-MM-YYYY
      }
    }
  }
  // Try fallback to date parse
  const parsed = Date.parse(cleanStr)
  if (!isNaN(parsed)) {
    return new Date(parsed).getMonth()
  }
  return null
}

export function HRDashboard({ 
  stats, 
  isLoading: isDashboardLoading,
  startDate = "",
  endDate = "",
  setStartDate,
  setEndDate,
  estagioRankingGroup,
  userGoalStatsMap = {},
  kanbanStatsByUser = {},
  onRequestUserKanbanStats,
}: HRDashboardProps) {
  const { perfil, isPerfilHydrated } = useAuth()
  const isOnlyAdmin = perfil?.role?.toLowerCase() === 'administrador' || perfil?.role?.toLowerCase() === 'desenvolvedor'
  const [rankingModalParams, setRankingModalParams] = useState<RankingContractModalParams | null>(null)
  const [colaboradoresCount, setColaboradoresCount] = useState(0)
  const [parceirosHomeOfficeCount, setParceirosHomeOfficeCount] = useState(0)
  const [companyTenureAnniversariesCount, setCompanyTenureAnniversariesCount] = useState(0)
  const [tenureAnniversaryList, setTenureAnniversaryList] = useState<TenureAnniversaryPerson[]>([])
  const [isTenureModalOpen, setIsTenureModalOpen] = useState(false)
  const [tenureSearchTerm, setTenureSearchTerm] = useState("")

  const [birthdayList, setBirthdayList] = useState<BirthdayPerson[]>([])
  const [isBirthdayModalOpen, setIsBirthdayModalOpen] = useState(false)
  const [birthdaySearchTerm, setBirthdaySearchTerm] = useState("")

  const [isMessagingModalOpen, setIsMessagingModalOpen] = useState(false)
  const [selectedColabForMessage, setSelectedColabForMessage] = useState<{ id?: string; name?: string } | null>(null)

  const handleOpenMessageForColab = (person: { id?: string; name: string }) => {
    setSelectedColabForMessage({ id: person.id, name: person.name })
    setIsMessagingModalOpen(true)
  }

  const handleOpenRankingModal = (params: RankingContractModalParams) => {
    setRankingModalParams(params)
  }
  const [expandedSupervisorIds, setExpandedSupervisorIds] = useState<Record<string, boolean>>({})
  const [entrevistasCount, setEntrevistasCount] = useState(0)
  const [advertenciasCount, setAdvertenciasCount] = useState(0)
  const [birthdaysCount, setBirthdaysCount] = useState(0)
  const [interviews, setInterviews] = useState<Interview[]>([])
  const [dashboardInterviewTab, setDashboardInterviewTab] = useState<"ENTREVISTAS" | "LIGAÇÕES">("ENTREVISTAS")

  const [tempStartDate, setTempStartDate] = useState(startDate)
  const [tempEndDate, setTempEndDate] = useState(endDate)

  useEffect(() => {
    setTempStartDate(startDate)
    setTempEndDate(endDate)
  }, [startDate, endDate])

  const firstName = useMemo(() => {
    if (!perfil?.nome) return "GESTOR"
    return perfil.nome.trim().split(/\s+/)[0].toUpperCase()
  }, [perfil?.nome])

  // UseEffect to load actual numbers and fallback safely to offline local cache
  useEffect(() => {
    async function loadStats() {
      // 1. Initial Local Cache Fallback
      let colabsLocal: any[] = []
      let interviewsLocal: Record<string, unknown>[] = []
      let warningsLocal: Record<string, unknown>[] = []

      try {
        const savedColabs = localStorage.getItem("shark_hr_collaborators_spreadsheet")
        if (savedColabs) {
          colabsLocal = JSON.parse(savedColabs)
        }
      } catch (e) {
        console.error("Local colabs read err:", e)
      }

      try {
        const savedInterviews = localStorage.getItem("shark_hr_interviews_spreadsheet")
        if (savedInterviews) {
          interviewsLocal = JSON.parse(savedInterviews)
        }
      } catch (e) {
        console.error("Local interviews read err:", e)
      }

      try {
        const savedWarnings = localStorage.getItem("hr_warning_records_v2")
        if (savedWarnings) {
          warningsLocal = JSON.parse(savedWarnings)
        }
      } catch (e) {
        console.error("Local warnings read err:", e)
      }

      const activeColabsLocal = colabsLocal.filter((item: any) => {
        const status = item.status || "Ativo"
        return status !== "Inativo"
      })

      const isHomeOffice = (item: any) => {
        const loc = (item.workLocation || item.local_trabalho || "").toLowerCase()
        const r = (item.role || item.cargo || item.funcao || "").toLowerCase()
        return loc.includes("home office") || r.includes("home office")
      }

      const presenciaisLocal = activeColabsLocal.filter((item: any) => !isHomeOffice(item))
      const homeOfficeLocal = activeColabsLocal.filter((item: any) => isHomeOffice(item))

      setColaboradoresCount(presenciaisLocal.length)
      setParceirosHomeOfficeCount(homeOfficeLocal.length)
      setEntrevistasCount(interviewsLocal.length)
      setAdvertenciasCount(warningsLocal.length)

      try {
        const mappedLocal = (interviewsLocal as unknown as Interview[]).map((item) => ({
          id: item.id || "",
          name: item.name || "",
          phone: item.phone || "",
          date: item.date || "",
          time: item.time || "",
          fase: item.fase || "",
          plataforma: item.plataforma || "",
          area: item.area || "",
          notes: item.notes || "",
          tipo: item.tipo || "ENTREVISTAS"
        }))
        setInterviews(mappedLocal)
      } catch (err) {
        console.error("Local interviews map err:", err)
      }

      const today = new Date()
      const currentMonthNum = today.getMonth() + 1
      const currentYearNum = today.getFullYear()

      const birthLocalCount = activeColabsLocal.filter((item: any) => {
        const dateStr = item.birthDate || item.data_nascimento || ""
        const m = getBirthdayMonth(dateStr)
        return m !== null && (m + 1) === currentMonthNum
      }).length
      setBirthdaysCount(birthLocalCount)

      const birthdayLocalPeople: BirthdayPerson[] = activeColabsLocal
        .filter((item: any) => {
          const dateStr = item.birthDate || item.data_nascimento || ""
          const m = getBirthdayMonth(dateStr)
          return m !== null && (m + 1) === currentMonthNum
        })
        .map((item: any) => {
          const dateStr = item.birthDate || item.data_nascimento || ""
          const parts = parseDateParts(dateStr)
          const formattedBirth = parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}` : dateStr
          return {
            id: item.id || String(Math.random()),
            name: item.name || item.nome || "Colaborador",
            role: item.role || item.cargo || item.funcao || "Colaborador",
            locationType: isHomeOffice(item) ? "Home Office" : "Presencial",
            birthDate: formattedBirth,
            day: parts ? parts.day : 0
          }
        })
        .sort((a, b) => a.day - b.day)
      setBirthdayList(birthdayLocalPeople)

      const tenureLocalPeople: TenureAnniversaryPerson[] = activeColabsLocal
        .filter((item: any) => {
          const admissionDateStr = item.joinDate || item.data_admissao || ""
          return isTenureAnniversaryInMonth(admissionDateStr, currentMonthNum, currentYearNum)
        })
        .map((item: any) => {
          const admissionDateStr = item.joinDate || item.data_admissao || ""
          const parts = parseDateParts(admissionDateStr)
          const years = parts ? (currentYearNum - parts.year) : 1
          const formattedAdmission = parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}` : admissionDateStr
          return {
            id: item.id || String(Math.random()),
            name: item.name || item.nome || "Colaborador",
            role: item.role || item.cargo || item.funcao || "Colaborador",
            locationType: isHomeOffice(item) ? "Home Office" : "Presencial",
            admissionDate: formattedAdmission,
            yearsCompleted: years
          }
        })
      setCompanyTenureAnniversariesCount(tenureLocalPeople.length)
      setTenureAnniversaryList(tenureLocalPeople)

      // 2. Direct Supabase Query fetch
      try {
        const { data: colabsData, error: colabsErr } = await supabase
          .from("hr_colaboradores")
          .select("*")
        
        if (colabsData && !colabsErr) {
          const activeSupa = colabsData.filter((item: any) => {
            const status = item.status || "Ativo"
            return status !== "Inativo"
          })
          
          const presenciaisSupa = activeSupa.filter((item: any) => !isHomeOffice(item))
          const homeOfficeSupa = activeSupa.filter((item: any) => isHomeOffice(item))

          setColaboradoresCount(presenciaisSupa.length)
          setParceirosHomeOfficeCount(homeOfficeSupa.length)

          const birthSupaCount = activeSupa.filter((item: any) => {
            const dateStr = item.data_nascimento || item.birthDate || ""
            const m = getBirthdayMonth(dateStr)
            return m !== null && (m + 1) === currentMonthNum
          }).length
          setBirthdaysCount(birthSupaCount)

          const birthdaySupaPeople: BirthdayPerson[] = activeSupa
            .filter((item: any) => {
              const dateStr = item.data_nascimento || item.birthDate || ""
              const m = getBirthdayMonth(dateStr)
              return m !== null && (m + 1) === currentMonthNum
            })
            .map((item: any) => {
              const dateStr = item.data_nascimento || item.birthDate || ""
              const parts = parseDateParts(dateStr)
              const formattedBirth = parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}` : dateStr
              return {
                id: item.id || String(Math.random()),
                name: item.nome || item.name || "Colaborador",
                role: item.cargo || item.funcao || item.role || "Colaborador",
                locationType: isHomeOffice(item) ? "Home Office" : "Presencial",
                birthDate: formattedBirth,
                day: parts ? parts.day : 0
              }
            })
            .sort((a, b) => a.day - b.day)
          setBirthdayList(birthdaySupaPeople)

          const tenureSupaPeople: TenureAnniversaryPerson[] = activeSupa
            .filter((item: any) => {
              const admissionDateStr = item.data_admissao || item.joinDate || ""
              return isTenureAnniversaryInMonth(admissionDateStr, currentMonthNum, currentYearNum)
            })
            .map((item: any) => {
              const admissionDateStr = item.data_admissao || item.joinDate || ""
              const parts = parseDateParts(admissionDateStr)
              const years = parts ? (currentYearNum - parts.year) : 1
              const formattedAdmission = parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}` : admissionDateStr
              return {
                id: item.id || String(Math.random()),
                name: item.nome || item.name || "Colaborador",
                role: item.cargo || item.funcao || item.role || "Colaborador",
                locationType: isHomeOffice(item) ? "Home Office" : "Presencial",
                admissionDate: formattedAdmission,
                yearsCompleted: years
              }
            })
          setCompanyTenureAnniversariesCount(tenureSupaPeople.length)
          setTenureAnniversaryList(tenureSupaPeople)
        }

        const { data: interviewsData } = await supabase
          .from("hr_interviews")
          .select("*")
        
        if (interviewsData) {
          setEntrevistasCount(interviewsData.length)
          const mappedSupa = (interviewsData as unknown as Interview[]).map((item) => ({
            id: item.id || "",
            name: item.name || "",
            phone: item.phone || "",
            date: item.date || "",
            time: item.time || "",
            fase: item.fase || "",
            plataforma: item.plataforma || "",
            area: item.area || "",
            notes: item.notes || "",
            tipo: item.tipo || "ENTREVISTAS"
          }))
          setInterviews(mappedSupa)
        }

        const { data: warningsData } = await supabase
          .from("hr_advertencias")
          .select("id")
        
        if (warningsData) {
          setAdvertenciasCount(warningsData.length)
        }
      } catch (err) {
        console.warn("Failed to query live dashboard statistics, offline cache remains active:", err)
      }
    }

    loadStats()
  }, [])

  // Custom HR Metrics Cards
  const metrics: HRMetric[] = [
    {
      title: "Colaboradores Ativos",
      value: colaboradoresCount,
      description: "Profissionais presenciais contratados",
      icon: Users,
      color: "text-blue-600",
      bgColor: "bg-blue-50",
      href: "/colaboradores?tab=presenciais"
    },
    {
      title: "Parceiros Home Office Ativos",
      value: parceirosHomeOfficeCount,
      description: "Profissionais em regime home office",
      icon: Laptop,
      color: "text-indigo-600",
      bgColor: "bg-indigo-50",
      href: "/colaboradores?tab=home_office"
    },
    {
      title: "Aniversariantes do Mês",
      value: birthdaysCount,
      description: "Datas de nascimento este mês",
      icon: Cake,
      color: "text-rose-600",
      bgColor: "bg-rose-50",
      onClick: () => {
        setBirthdaySearchTerm("")
        setIsBirthdayModalOpen(true)
      }
    },
    {
      title: "Aniversariantes de Tempo Empresa",
      value: companyTenureAnniversariesCount,
      description: "Completando 1 ou mais anos este mês",
      icon: Award,
      color: "text-[#1C2643]",
      bgColor: "bg-[#1C2643]/10",
      onClick: () => {
        setTenureSearchTerm("")
        setIsTenureModalOpen(true)
      }
    },
    {
      title: "Entrevistas Agendadas",
      value: entrevistasCount,
      description: "Recrutamento ativo este mês",
      icon: Calendar,
      color: "text-emerald-600",
      bgColor: "bg-emerald-50",
      href: "/entrevistas"
    },
    {
      title: "Advertências",
      value: advertenciasCount,
      description: "Registros de disciplina",
      icon: AlertTriangle,
      color: "text-amber-600",
      bgColor: "bg-amber-50",
      href: "/advertencias"
    }
  ]

  const getTodayDateStr = () => {
    const d = new Date()
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const todayDateStr = getTodayDateStr()
  const todayList = interviews.filter(i => {
    if (i.date !== todayDateStr) return false
    const itemTipo = i.tipo || "ENTREVISTAS"
    if (dashboardInterviewTab === "ENTREVISTAS") {
      return itemTipo === "ENTREVISTAS" || i.fase === "Entrevista"
    }
    return itemTipo === "LIGAÇÕES" && i.fase !== "Entrevista"
  })
  const countToday = todayList.length

  const monthlyGoal = stats?.monthlyGoal || 350000
  const monthlyProduced = stats?.monthlyProduced || 0
  const progressPercent = monthlyGoal > 0 ? Math.round((monthlyProduced / monthlyGoal) * 100) : 0
  const remainingValue = Math.max(0, monthlyGoal - monthlyProduced)
  const brokerRankings = stats?.brokerRankings || []
  const visibleBrokerRankings = React.useMemo(
    () => (brokerRankings || []).filter(hasRankingActivity),
    [brokerRankings]
  )

  return (
    <div className="space-y-8 animate-fade-in text-slate-800">
      {/* Greetings Hero & Campaign Photo Row (Photo on the left, Greetings on the right) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-4 w-full items-stretch py-2" id="dashboard-greetings-photo-container">
        {/* PHOTO CARD (Matched exactly to other dashboards proportions and size) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }} 
          animate={{ opacity: 1, y: 0 }} 
          transition={{ delay: 0.28 }}
          className="md:col-span-3 relative overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-lg shadow-[#1C2643]/5 h-[315px] md:h-[336px] lg:h-[406px] xl:h-[448px] w-full max-w-[343px] shrink-0"
        >
          {!isPerfilHydrated ? (
            <div className="absolute inset-0 bg-slate-100 animate-pulse" />
          ) : perfil?.foto_campanha_url || perfil?.avatar_url ? (
            <Image 
              src={perfil?.foto_campanha_url || perfil?.avatar_url || ""} 
              alt={perfil.nome || "Colaborador"} 
              fill 
              className="object-cover object-top"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="absolute inset-0 bg-[#1C2643]/5 flex flex-col items-center justify-center text-[#1C2643]">
              <Users className="w-16 h-16 opacity-35" />
              <span className="text-[10px] font-black text-slate-400 mt-3 uppercase tracking-widest text-center px-4">Sem foto cadastrada</span>
            </div>
          )}
        </motion.div>

        {/* GREETINGS HERO (Located on the right side of the photo) */}
        <div className="md:col-span-9 relative overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm flex flex-col justify-center p-6 sm:p-8 min-h-[164px] lg:min-h-[200px]">
          <div className="relative z-10 max-w-2xl space-y-2.5">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight uppercase text-[#1C2643]">
              Olá, {firstName}
            </h1>
            <p className="text-slate-700 text-[12px] sm:text-[13px] font-medium leading-relaxed">
              Seja bem-vindo ao painel central de Recursos Humanos. Aqui você pode gerenciar todas as rotinas internas, acompanhar contratações e acompanhar termos comportamentais.
            </p>
          </div>
        </div>
      </div>

      {/* ROW 1: SUMMARY CARDS (TWO COLUMNS, TWO ROWS) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full" id="dashboard-summary-cards-grid">
        {metrics.map((metric, index) => {
          const Icon = metric.icon
          const cardInner = (
            <Card className="border border-slate-150 rounded-2xl shadow-sm hover:shadow-md bg-white overflow-hidden h-full text-left w-full">
              <CardContent className="p-6 flex items-center justify-between h-full">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    {metric.title}
                  </p>
                  <p className="text-2xl font-black text-[#1C2643]">
                    {metric.value}
                  </p>
                  <p className="text-[10px] font-medium text-slate-500">
                    {metric.description}
                  </p>
                </div>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${metric.bgColor} ${metric.color}`}>
                  <Icon className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          )

          return (
            <motion.div
              key={metric.title}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              {metric.onClick ? (
                <button 
                  type="button" 
                  onClick={metric.onClick} 
                  className="block transition-all hover:-translate-y-1 duration-200 h-full w-full text-left cursor-pointer"
                >
                  {cardInner}
                </button>
              ) : (
                <Link href={metric.href || "#"} className="block transition-all hover:-translate-y-1 duration-200 h-full">
                  {cardInner}
                </Link>
              )}
            </motion.div>
          )
        })}
      </div>

      {/* ROW 2: APPOINTMENTS OF THE DAY (Interviews & Calls) */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="w-full"
        id="dashboard-appointments-card-hr"
      >
        <Card className="border border-slate-200 bg-white rounded-2xl shadow-sm">
          <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 h-full">
            <div className="flex flex-col sm:flex-row sm:items-center gap-6 shrink-0 md:border-r border-slate-100 pr-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                  <Clock className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">
                    {dashboardInterviewTab === "ENTREVISTAS" ? "Entrevistas de Hoje" : "Ligações de Hoje"}
                  </p>
                  <p className="text-2xl font-black text-[#1C2643] leading-none">
                    {countToday} {countToday === 1 ? "agendada" : "agendadas"}
                  </p>
                </div>
              </div>

              {/* Toggle switch inside the card */}
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setDashboardInterviewTab("ENTREVISTAS")}
                  className={cn(
                    "px-4 py-1.5 text-[9px] font-black uppercase tracking-widest transition-all rounded-lg cursor-pointer",
                    dashboardInterviewTab === "ENTREVISTAS"
                      ? "bg-[#1C2643] text-white shadow shadow-[#1C2643]/20"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  ENTREVISTAS
                </button>
                <button
                  type="button"
                  onClick={() => setDashboardInterviewTab("LIGAÇÕES")}
                  className={cn(
                    "px-4 py-1.5 text-[9px] font-black uppercase tracking-widest transition-all rounded-lg cursor-pointer",
                    dashboardInterviewTab === "LIGAÇÕES"
                      ? "bg-[#1C2643] text-white shadow shadow-[#1C2643]/20"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  LIGAÇÕES
                </button>
              </div>
            </div>

            {/* Horários e Nomes de Hoje */}
            <div className="flex-1 min-w-0 w-full pl-1">
              {(() => {
                let cltCount = 0;
                let estagioCount = 0;
                let pjCount = 0;

                const cltTimes: Record<string, number> = {};
                const estagioTimes: Record<string, number> = {};
                const pjTimes: Record<string, number> = {};

                const formatHourMin = (timeStr: string) => {
                  if (!timeStr) return "14:00";
                  const parts = timeStr.split(":");
                  if (parts.length >= 2) {
                    return `${parts[0]}:${parts[1]}`;
                  }
                  return timeStr;
                };

                todayList.forEach(i => {
                  const areaLower = (i.area || "").toLowerCase().trim();
                  const timeKey = formatHourMin(i.time || "");
                  if (areaLower === "estágio" || areaLower === "estagio") {
                    estagioCount++;
                    estagioTimes[timeKey] = (estagioTimes[timeKey] || 0) + 1;
                  } else if (areaLower === "não estudas" || areaLower === "nao estudas" || areaLower === "pj") {
                    pjCount++;
                    pjTimes[timeKey] = (pjTimes[timeKey] || 0) + 1;
                  } else if (areaLower === "comercial" || areaLower === "operacional" || areaLower === "não estudam" || areaLower === "nao estudam") {
                    cltCount++;
                    cltTimes[timeKey] = (cltTimes[timeKey] || 0) + 1;
                  } else {
                    cltCount++;
                    cltTimes[timeKey] = (cltTimes[timeKey] || 0) + 1;
                  }
                });

                return (
                  <div className="grid grid-cols-3 gap-3 md:gap-4 w-full">
                    {/* CLT block */}
                    <div className="bg-slate-50 border border-slate-150 rounded-2xl p-3 md:p-4 flex flex-col items-center justify-center text-center shadow-sm hover:border-[#1C2643]/20 transition-all">
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 mb-1 pointer-events-none">
                        CLT
                      </span>
                      <span className="text-2xl md:text-3xl font-black text-[#1C2643] tracking-tighter">
                        {cltCount}
                      </span>
                      <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                        {cltCount === 1 ? "vaga" : "vagas"}
                      </span>
                      {Object.keys(cltTimes).length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-slate-200/60 w-full flex flex-wrap justify-center gap-1">
                          {Object.entries(cltTimes)
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([time, count]) => (
                              <span key={time} className="text-[11px] font-extrabold px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded border border-blue-100/80">
                                {time} ({count})
                              </span>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* ESTÁGIO block */}
                    <div className="bg-slate-50 border border-slate-150 rounded-2xl p-3 md:p-4 flex flex-col items-center justify-center text-center shadow-sm hover:border-[#1C2643]/20 transition-all">
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100 mb-1 pointer-events-none">
                        ESTÁGIO
                      </span>
                      <span className="text-2xl md:text-3xl font-black text-[#1C2643] tracking-tighter">
                        {estagioCount}
                      </span>
                      <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                        {estagioCount === 1 ? "vaga" : "vagas"}
                      </span>
                      {Object.keys(estagioTimes).length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-slate-200/60 w-full flex flex-wrap justify-center gap-1">
                          {Object.entries(estagioTimes)
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([time, count]) => (
                              <span key={time} className="text-[11px] font-extrabold px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded border border-emerald-100/80">
                                {time} ({count})
                              </span>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* PJ block */}
                    <div className="bg-slate-50 border border-slate-150 rounded-2xl p-3 md:p-4 flex flex-col items-center justify-center text-center shadow-sm hover:border-[#1C2643]/20 transition-all">
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 border border-indigo-100 mb-1 pointer-events-none">
                        PJ
                      </span>
                      <span className="text-2xl md:text-3xl font-black text-[#1C2643] tracking-tighter">
                        {pjCount}
                      </span>
                      <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                        {pjCount === 1 ? "vaga" : "vagas"}
                      </span>
                      {Object.keys(pjTimes).length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-slate-200/60 w-full flex flex-wrap justify-center gap-1">
                          {Object.entries(pjTimes)
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([time, count]) => (
                              <span key={time} className="text-[11px] font-extrabold px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded border border-indigo-100/80">
                                {time} ({count})
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ROW 3: HORIZONTAL PERIOD FILTER */}
      <motion.div 
        initial={{ opacity: 0, y: 15 }} 
        animate={{ opacity: 1, y: 0 }} 
        transition={{ delay: 0.26 }} 
        className="w-full"
      >
        <DashboardCard className="shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-white border border-slate-200">
          {/* Title & Icon */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 bg-amber-50 rounded-lg flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4 text-amber-500 fill-amber-500" />
            </div>
            <p className="text-[11px] font-black text-[#1C2643] uppercase tracking-widest">Filtrar por Período</p>
          </div>
          
          {/* Date Picker inputs */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 flex-1 max-w-xl">
            <div className="flex items-center gap-2 w-full">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest shrink-0">Início</span>
              <input 
                type="date" 
                value={tempStartDate}
                onChange={(e) => setTempStartDate(e.target.value)}
                className="w-full text-[11px] font-bold text-[#1C2643] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[#1C2643]/20"
              />
            </div>
            <div className="flex items-center gap-2 w-full">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest shrink-0">Fim</span>
              <input 
                type="date" 
                value={tempEndDate}
                onChange={(e) => setTempEndDate(e.target.value)}
                className="w-full text-[11px] font-bold text-[#1C2643] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-[#1C2643]/20"
              />
            </div>
          </div>

          {/* Buttons on the right */}
          <div className="flex items-center gap-2 shrink-0">
            <button 
              onClick={() => {
                if (setStartDate && setEndDate) {
                  setStartDate(tempStartDate);
                  setEndDate(tempEndDate);
                }
              }}
              disabled={!tempStartDate && !tempEndDate}
              className="px-4 py-2 bg-[#1C2643] text-white text-[10px] font-black rounded-lg hover:bg-[#1C2643]/90 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-sm h-8 flex items-center justify-center cursor-pointer"
            >
              FILTRAR
            </button>
            <button 
              onClick={() => {
                const todayStr = format(new Date(), "yyyy-MM-dd");
                setTempStartDate(todayStr);
                setTempEndDate(todayStr);
                if (setStartDate && setEndDate) {
                  setStartDate(todayStr);
                  setEndDate(todayStr);
                }
              }}
              className="px-4 py-2 bg-slate-50 text-slate-600 border border-slate-200 text-[10px] font-black rounded-lg hover:bg-slate-100 transition-all active:scale-95 shadow-sm h-8 flex items-center justify-center cursor-pointer"
            >
              HOJE
            </button>
            <button 
              onClick={() => {
                const now = new Date();
                const firstDay = format(new Date(now.getFullYear(), now.getMonth(), 1), "yyyy-MM-dd");
                const lastDay = format(new Date(now.getFullYear(), now.getMonth() + 1, 0), "yyyy-MM-dd");
                setTempStartDate(firstDay);
                setTempEndDate(lastDay);
                if (setStartDate && setEndDate) {
                  setStartDate(firstDay);
                  setEndDate(lastDay);
                }
              }}
              className="px-4 py-2 bg-slate-50 text-slate-600 border border-slate-200 text-[10px] font-black rounded-lg hover:bg-slate-100 transition-all active:scale-95 shadow-sm h-8 flex items-center justify-center cursor-pointer"
            >
              MÊS
            </button>
          </div>
        </DashboardCard>
      </motion.div>

      {/* ROW 4: META MENSAL DA EMPRESA & RANKING DE VENDAS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full">
        {/* Meta mensal da empresa (velocimetro) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }} 
          animate={{ opacity: 1, y: 0 }} 
          transition={{ delay: 0.28 }}
          className="lg:col-span-4"
        >
          <DashboardCard className="flex flex-col shadow-sm border-slate-200 h-full">
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                   <p className="text-[12px] font-black text-[#718198] uppercase tracking-widest">Meta Mensal da Empresa</p>
                   <div className="bg-[#1C2643]/5 p-2 rounded-xl">
                      <Target className="w-5 h-5 text-[#1C2643]" />
                   </div>
                </div>
                <p className="text-xl font-black text-[#1C2643] tracking-tighter mb-4 break-words">{formatCurrency(monthlyGoal)}</p>
              </div>
              
              <div className="flex-1 flex flex-col items-center justify-center py-4 relative">
                <div className="w-full max-w-[260px]">
                  <Gauge value={progressPercent} producedValue={monthlyProduced} />
                </div>
                <div className="mt-4 flex flex-col items-center justify-center">
                   {isDashboardLoading ? (
                     <Loader2 className="w-8 h-8 animate-spin text-[#1C2643]" />
                   ) : (
                     <p className="text-3xl sm:text-4xl lg:text-5xl font-black text-[#1C2643] tracking-tighter leading-none">{progressPercent}%</p>
                   )}
                   <p className="text-[11px] font-bold text-[#718198] uppercase tracking-widest mt-2 tracking-[0.3em]">PROGRESSO TOTAL</p>
                </div>
              </div>

              <div className="space-y-4 mt-auto">
                <div className="flex flex-col items-center gap-2">
                  <div className="flex items-center gap-2 bg-emerald-50 text-emerald-600 px-4 py-2 rounded-full border border-emerald-100">
                    <TrendingUp className="w-4 h-4" />
                    <span className="text-[11px] font-black uppercase tracking-widest text-center">
                      ESTATÍSTICAS EM TEMPO REAL
                    </span>
                  </div>
                  <p className="text-[12px] sm:text-[13px] font-bold text-slate-500 mt-2 text-center">
                    {remainingValue > 0 ? (
                      <>Faltam <span className="text-[#1C2643] font-black">{formatCurrency(remainingValue)}</span> para a meta</>
                    ) : (
                      <span className="text-emerald-600 font-black">A meta da empresa foi superada!</span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </DashboardCard>
        </motion.div>

        {/* Ranking de Vendas dos corretores */}
        <motion.div 
          initial={{ opacity: 0, x: 20 }} 
          animate={{ opacity: 1, x: 0 }} 
          transition={{ delay: 0.3 }} 
          className="lg:col-span-8"
        >
          <DashboardCard className="lg:h-[540px] shadow-sm flex flex-col bg-white border-slate-200 overflow-hidden h-full">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100 shrink-0">
               <div className="flex items-center gap-3">
                 <h3 className="text-xl font-black text-[#1C2643] tracking-tighter uppercase">Ranking de Vendas</h3>
                 <Trophy className="w-6 h-6 text-amber-500 fill-amber-500" />
               </div>
            </div>

            <div className="flex-1 overflow-auto custom-scrollbar">
            {isDashboardLoading && (!brokerRankings || brokerRankings.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Loader2 className="w-12 h-12 animate-spin text-[#1C2643] opacity-20" />
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] animate-pulse">
                  Atualizando Rankings...
                </p>
              </div>
            ) : visibleBrokerRankings.length > 0 ? (
              <table className="w-full text-left border-collapse min-w-[800px]">
                <thead>
                  <tr className="bg-slate-50/50 border-b border-slate-200">
                    <th className="px-4 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Posição e Nome</th>
                    <th className="px-4 py-3 text-[10px] font-black text-emerald-500 uppercase tracking-widest text-right bg-slate-50">Clientes Aprovados</th>
                    <th className="px-4 py-3 text-[10px] font-black text-emerald-600 uppercase tracking-widest text-[#1C2643] text-right bg-emerald-100/50 justify-end">Produção (Pagos)</th>
                    <th className="px-4 py-3 text-[10px] font-black text-orange-600 uppercase tracking-widest text-[#1C2643] text-right bg-orange-100/50 justify-end">Em Andamento</th>
                    <th className="px-4 py-3 text-[10px] font-black text-blue-600 uppercase tracking-widest text-[#1C2643] text-right bg-blue-100/50 justify-end">Digitadas Hoje</th>
                  </tr>
                </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleBrokerRankings.map((rank, idx) => {
                      const isUser = rank.corretor_id === perfil?.id
                      const position = idx + 1
                      const isSupervisorRow = rank.funcao?.toLowerCase() === "supervisor"
                      const isGroupRow = rank.corretor_id === 'ESTAGIL_AND_PJ'
                      const isExpanded = !!expandedSupervisorIds[rank.corretor_id]
                      return (
                        <React.Fragment key={rank.corretor_id || idx}>
                          <tr 
                            onClick={isGroupRow ? () => {
                              setExpandedSupervisorIds(prev => ({
                                ...prev,
                                [rank.corretor_id]: !prev[rank.corretor_id]
                              }))
                            } : undefined}
                            className={cn(
                              "transition-colors",
                              isUser ? "bg-[#1C2643]/5" : "hover:bg-slate-50/80",
                              isGroupRow && "cursor-pointer"
                            )}
                          >
                            <td className="px-4 py-4">
                              {!isGroupRow ? (
                                <RankingNameHoverCard
                                  userId={rank.corretor_id}
                                  name={rank.name}
                                  avatarUrl={rank.avatar_url || userGoalStatsMap[rank.corretor_id]?.avatar_url}
                                  funcao={rank.funcao || userGoalStatsMap[rank.corretor_id]?.funcao}
                                  goalStats={userGoalStatsMap[rank.corretor_id] || {
                                    goal: isSupervisorRow ? 448000 : 47000,
                                    produced: rank.totalPaid || 0,
                                    remaining: Math.max(0, (isSupervisorRow ? 448000 : 47000) - (rank.totalPaid || 0)),
                                    avatar_url: rank.avatar_url,
                                    funcao: rank.funcao,
                                  }}
                                  kanbanStats={kanbanStatsByUser[rank.corretor_id]}
                                  onRequestKanbanStats={onRequestUserKanbanStats}
                                  className="w-full group"
                                >
                                  <div className="flex items-center gap-3 w-full">
                                    <div className={cn(
                                      "w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 border",
                                      position === 1 ? "bg-amber-100 text-amber-600 border-amber-200" : 
                                      position === 2 ? "bg-slate-100 text-slate-500 border-slate-200" :
                                      position === 3 ? "bg-orange-100 text-orange-600 border-orange-200" :
                                      "bg-white text-slate-400 border-slate-100"
                                    )}>
                                      {position}º
                                    </div>
                                    <RankingUserAvatar
                                      name={rank.name}
                                      avatarUrl={rank.avatar_url || userGoalStatsMap[rank.corretor_id]?.avatar_url}
                                      sizeClass="w-8 h-8"
                                      textClass="text-[10px]"
                                    />
                                    <div>
                                      <div className="flex items-center gap-1.5 min-w-[120px]">
                                        <p className={cn(
                                          "text-[14px] font-black tracking-tight group-hover:text-indigo-700 transition-colors",
                                          isUser ? "text-[#1C2643]" : "text-slate-700"
                                        )}>
                                          {formatName(rank.name)} {isUser && !isSupervisorRow && "(Você)"}
                                        </p>
                                      </div>
                                      <p className="text-[10px] font-bold text-slate-400 tracking-tighter">SUP: {formatName(rank.supervisor)}</p>
                                    </div>
                                  </div>
                                </RankingNameHoverCard>
                              ) : (
                                <div className="flex items-center gap-3">
                                  <div className={cn(
                                    "w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 border",
                                    position === 1 ? "bg-amber-100 text-amber-600 border-amber-200" : 
                                    position === 2 ? "bg-slate-100 text-slate-500 border-slate-200" :
                                    position === 3 ? "bg-orange-100 text-orange-600 border-orange-200" :
                                    "bg-white text-slate-400 border-slate-100"
                                  )}>
                                    {position}º
                                  </div>
                                  <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                    <Users className="w-4 h-4 text-[#1C2643]" />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-1.5 min-w-[120px]">
                                      <p className={cn(
                                        "text-[14px] font-black tracking-tight",
                                        isUser ? "text-[#1C2643]" : "text-slate-700"
                                      )}>
                                        {formatName(rank.name)}
                                      </p>
                                      {isExpanded ? (
                                        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                                      ) : (
                                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                      )}
                                    </div>
                                    <p className="text-[10px] font-bold text-slate-400 tracking-tighter">SUP: {formatName(rank.supervisor)}</p>
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-4 text-right bg-slate-50/50">
                              <div className="flex flex-col items-end">
                                <span className="text-[14px] font-black text-[#1C2643]">{rank.approvedTicketsCount || 0}</span>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
                                  {(rank.approvedTicketsCount || 0) === 1 ? 'Chamado' : 'Chamados'}
                                </span>
                              </div>
                            </td>
                            <td className={cn(
                              "px-4 py-4 text-right transition-colors",
                              isUser ? "bg-emerald-100/70" : "bg-emerald-100/25"
                            )}>
                              <div className="flex flex-col items-end">
                                <span className="text-[14px] font-black text-[#1C2643]">{formatCurrency(rank.totalPaid)}</span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenRankingModal({
                                      personId: rank.corretor_id,
                                      personName: rank.nome,
                                      category: 'paid',
                                      categoryLabel: 'Produção (Pagos)'
                                    });
                                  }}
                                  className="text-[10px] font-bold text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                  title="Clique para ver contratos"
                                >
                                  {rank.countPaid} {rank.countPaid === 1 ? 'Contrato' : 'Contratos'}
                                </button>
                              </div>
                            </td>
                            <td className={cn(
                              "px-4 py-4 text-right transition-colors",
                              isUser ? "bg-orange-100/70" : "bg-orange-100/25"
                            )}>
                              <div className="flex flex-col items-end">
                                <span className="text-[14px] font-bold text-orange-600">{formatCurrency(rank.totalInProcess)}</span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenRankingModal({
                                      personId: rank.corretor_id,
                                      personName: rank.nome,
                                      category: 'in_process',
                                      categoryLabel: 'Em Andamento'
                                    });
                                  }}
                                  className="text-[10px] font-bold text-slate-500 hover:text-orange-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                  title="Clique para ver contratos"
                                >
                                  {rank.countInProcess} {rank.countInProcess === 1 ? 'Contrato' : 'Contratos'}
                                </button>
                              </div>
                            </td>
                            <td className={cn(
                              "px-4 py-4 text-right transition-colors",
                              isUser ? "bg-blue-100/70" : "bg-blue-100/25"
                            )}>
                              <div className="flex flex-col items-end">
                                <span className={cn(
                                  "text-[14px] font-bold",
                                  rank.totalToday > 0 ? "text-blue-600" : "text-slate-400"
                                )}>
                                  {formatCurrency(rank.totalToday)}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenRankingModal({
                                      personId: rank.corretor_id,
                                      personName: rank.nome,
                                      category: 'today',
                                      categoryLabel: 'Digitadas Hoje'
                                    });
                                  }}
                                  className="text-[10px] font-bold text-slate-500 hover:text-blue-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                  title="Clique para ver contratos"
                                >
                                  {rank.countToday} {rank.countToday === 1 ? 'Contrato' : 'Contratos'}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {isGroupRow && isExpanded && (
                            <tr className="bg-slate-50/50">
                              <td colSpan={5} className="p-4 border-t border-b border-dashed border-slate-250">
                                <div className="space-y-4 pl-6 select-none">
                                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                                    <Users className="w-4 h-4 text-[#1C2643]" />
                                    <h4 className="text-[10px] font-black text-[#1C2643] uppercase tracking-wider">
                                      Detalhamento do Grupo (Estágio & PJ)
                                    </h4>
                                  </div>

                                  {(() => {
                                    const activeGroupMembers = (rank.colaboracoes?.estagiarios || []).filter(hasRankingActivity)
                                    if (activeGroupMembers.length === 0) {
                                      return <p className="text-[10px] font-bold text-slate-400 italic">Nenhum colaborador estágio ou PJ ativo neste período.</p>
                                    }
                                    return (
                                      <div className="space-y-2">
                                        {activeGroupMembers.map((est, idx) => (
                                          <div key={est.estagiario_id} className="grid grid-cols-5 gap-4 text-slate-600 bg-emerald-50/20 p-3 border border-slate-50 shadow-sm rounded-2xl hover:bg-emerald-50/40 transition-colors">
                                            <div className="font-extrabold text-[10px] text-[#1C2643] truncate flex flex-col justify-center min-w-0">
                                              <div className="flex items-center gap-1.5">
                                                <span className="text-[9px] font-black text-[#1C2643]/70 bg-slate-100 border border-slate-200 rounded px-1 shrink-0 min-w-[18px] text-center">
                                                  {idx + 1}º
                                                </span>
                                                {est.isPJ ? (
                                                  <Briefcase className="w-4.5 h-4.5 text-blue-500 shrink-0" />
                                                ) : (
                                                  <GraduationCap className="w-4.5 h-4.5 text-emerald-500 shrink-0" />
                                                )}
                                                <span className="truncate">{formatName(est.nome)}</span>
                                                <span className="text-[8px] text-slate-400 ml-1.5 font-bold uppercase shrink-0">
                                                  ({est.isPJ ? "PJ" : "ESTÁGIO"})
                                                </span>
                                              </div>
                                              {est.supervisor && (
                                                <span className="text-[8px] font-bold text-slate-400 mt-0.5 pl-6 block shrink-0">
                                                  SUP: {formatName(est.supervisor)}
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-right">
                                              <div className="text-[11.5px] text-[#1C2643] font-extrabold">{est.approvedTicketsCount || 0}</div>
                                              <div className="text-[8.5px] text-slate-400 font-bold uppercase">Chamados</div>
                                            </div>
                                            <div className="text-right">
                                              <div className="text-[11.5px] text-emerald-600 font-extrabold">{formatCurrency(est.totalPaid)}</div>
                                              <div className="text-[8.5px] text-slate-400 font-bold uppercase">{est.countPaid} PG</div>
                                            </div>
                                            <div className="text-right">
                                              <div className="text-[11.5px] text-orange-600 font-extrabold">{formatCurrency(est.totalInProcess)}</div>
                                              <div className="text-[8.5px] text-slate-400 font-bold uppercase">{est.countInProcess} AND</div>
                                            </div>
                                            <div className="text-right">
                                              <div className="text-[11.5px] text-blue-600 font-extrabold">{formatCurrency(est.totalToday)}</div>
                                              <div className="text-[8.5px] text-slate-400 font-bold uppercase">{est.countToday} DIG</div>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )
                                  })()}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <div className="flex flex-col items-center justify-center py-10 opacity-30">
                <Trophy className="w-12 h-12 mb-4" />
                <p className="text-[11px] font-black text-[#1C2643] uppercase tracking-[0.2em]">Sem resultados para este período</p>
              </div>
            )}
            </div>
          </DashboardCard>
        </motion.div>

        {estagioRankingGroup && estagioRankingGroup.colaboracoes?.estagiarios && estagioRankingGroup.colaboracoes.estagiarios.length > 0 && (() => {
          const estagiariosList = estagioRankingGroup.colaboracoes.estagiarios
            .filter(e => !e.isPJ && hasRankingActivity(e))
          
          const colaboradoresPJList = estagioRankingGroup.colaboracoes.estagiarios
            .filter(e => e.isPJ && hasRankingActivity(e))
            .sort((a, b) => (b.totalPaid || 0) - (a.totalPaid || 0))

          if (estagiariosList.length === 0 && (!isOnlyAdmin || colaboradoresPJList.length === 0)) {
            return null
          }

          return (
            <div className="lg:col-span-12 space-y-6 mt-6 animate-fade-in" id="estagio-pj-ranking-card-hr">
              {/* RANKING ESTAGIÁRIOS */}
              {estagiariosList.length > 0 && (
                <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.35 }}>
                  <DashboardCard className="h-full shadow-lg shadow-[#1C2643]/5 flex flex-col bg-white !p-4.5 sm:!p-5 !rounded-[24px] border border-slate-100">
                    <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-50">
                      <div className="flex items-center gap-3">
                        <h3 className="text-xl font-black text-[#1C2643] tracking-tighter uppercase">Ranking Estagiários</h3>
                        <GraduationCap className="w-6 h-6 text-emerald-500" />
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col overflow-x-auto custom-scrollbar">
                      <table className="w-full text-left border-collapse min-w-[800px]">
                        <thead>
                          <tr className="bg-slate-50/50 border-b border-slate-200">
                            <th className="px-4 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Posição e Nome</th>
                            <th className="px-4 py-3 text-[10px] font-black text-emerald-500 uppercase tracking-widest text-right bg-slate-50">Clientes Aprovados</th>
                            <th className="px-4 py-3 text-[10px] font-black text-emerald-600 uppercase tracking-widest text-right bg-emerald-100/50">Produção (Pagos)</th>
                            <th className="px-4 py-3 text-[10px] font-black text-orange-600 uppercase tracking-widest text-right bg-orange-100/50">Em Andamento</th>
                            <th className="px-4 py-3 text-[10px] font-black text-blue-600 uppercase tracking-widest text-right bg-blue-100/50">Digitadas Hoje</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {estagiariosList.map((est, idx) => {
                            const position = idx + 1
                            return (
                              <tr key={est.estagiario_id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 py-4">
                                  <RankingNameHoverCard
                                    userId={est.estagiario_id}
                                    name={est.nome}
                                    avatarUrl={est.avatar_url || userGoalStatsMap[est.estagiario_id]?.avatar_url}
                                    funcao={userGoalStatsMap[est.estagiario_id]?.funcao || "Estágio"}
                                    goalStats={userGoalStatsMap[est.estagiario_id] || {
                                      goal: 47000,
                                      produced: est.totalPaid || 0,
                                      remaining: Math.max(0, 47000 - (est.totalPaid || 0)),
                                      avatar_url: est.avatar_url,
                                      funcao: "Estágio",
                                    }}
                                    kanbanStats={kanbanStatsByUser[est.estagiario_id]}
                                    onRequestKanbanStats={onRequestUserKanbanStats}
                                    className="w-full group"
                                  >
                                    <div className="flex items-center gap-3 w-full">
                                      <div className={cn(
                                        "w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 border",
                                        position === 1 ? "bg-amber-100 text-amber-600 border-amber-200" : 
                                        position === 2 ? "bg-slate-500 text-white border-slate-500" :
                                        position === 3 ? "bg-orange-100 text-orange-600 border-orange-200" :
                                        "bg-slate-50 text-slate-400 border-slate-100"
                                      )}>
                                        {position}º
                                      </div>
                                      <RankingUserAvatar
                                        name={est.nome}
                                        avatarUrl={est.avatar_url || userGoalStatsMap[est.estagiario_id]?.avatar_url}
                                        sizeClass="w-8 h-8"
                                        textClass="text-[10px]"
                                      />
                                      <div className="flex flex-col">
                                        <div className="flex items-center gap-1.5">
                                          <GraduationCap className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                          <span className="text-[14px] font-black tracking-tight text-[#1C2643] group-hover:text-indigo-700 transition-colors">
                                            {formatName(est.nome)}
                                          </span>
                                          <span className="text-[10px] font-black text-slate-400 ml-1">
                                            (ESTÁGIO)
                                          </span>
                                        </div>
                                        {est.supervisor && (
                                          <p className="text-[10px] font-bold text-slate-400 tracking-tighter mt-0.5">
                                            SUP: {formatName(est.supervisor)}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </RankingNameHoverCard>
                                </td>
                                <td className="px-4 py-4 text-right bg-slate-50/50">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-black text-[#1C2643]">{est.approvedTicketsCount || 0}</span>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
                                      {(est.approvedTicketsCount || 0) === 1 ? 'Chamado' : 'Chamados'}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-emerald-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-black text-[#1C2643]">{formatCurrency(est.totalPaid)}</span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: est.estagiario_id,
                                          personName: est.nome,
                                          category: 'paid',
                                          categoryLabel: 'Produção (Pagos)'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countPaid} {est.countPaid === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-orange-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-bold text-orange-600">{formatCurrency(est.totalInProcess)}</span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: est.estagiario_id,
                                          personName: est.nome,
                                          category: 'in_process',
                                          categoryLabel: 'Em Andamento'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-orange-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countInProcess} {est.countInProcess === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-blue-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className={cn(
                                      "text-[14px] font-bold",
                                      est.totalToday > 0 ? "text-blue-600" : "text-slate-400"
                                    )}>
                                      {formatCurrency(est.totalToday)}
                                    </span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: est.estagiario_id,
                                          personName: est.nome,
                                          category: 'today',
                                          categoryLabel: 'Digitadas Hoje'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-blue-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countToday} {est.countToday === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </DashboardCard>
                </motion.div>
              )}

              {/* RANKING COLABORADORES PJ */}
              {isOnlyAdmin && colaboradoresPJList.length > 0 && (
                <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 }}>
                  <DashboardCard className="h-full shadow-lg shadow-[#1C2643]/5 flex flex-col bg-white !p-4.5 sm:!p-5 !rounded-[24px] border border-slate-100">
                    <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-50">
                      <div className="flex items-center gap-3">
                        <h3 className="text-xl font-black text-[#1C2643] tracking-tighter uppercase">Ranking Colaboradores PJ</h3>
                        <Briefcase className="w-6 h-6 text-blue-500" />
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col overflow-x-auto custom-scrollbar">
                      <table className="w-full text-left border-collapse min-w-[800px]">
                        <thead>
                          <tr className="bg-slate-50/50 border-b border-slate-200">
                            <th className="px-4 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Posição e Nome</th>
                            <th className="px-4 py-3 text-[10px] font-black text-emerald-500 uppercase tracking-widest text-right bg-slate-50">Clientes Aprovados</th>
                            <th className="px-4 py-3 text-[10px] font-black text-emerald-600 uppercase tracking-widest text-right bg-emerald-100/50">Produção (Pagos)</th>
                            <th className="px-4 py-3 text-[10px] font-black text-orange-600 uppercase tracking-widest text-right bg-orange-100/50">Em Andamento</th>
                            <th className="px-4 py-3 text-[10px] font-black text-blue-600 uppercase tracking-widest text-right bg-blue-100/50">Digitadas Hoje</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {colaboradoresPJList.map((est, idx) => {
                            const position = idx + 1
                            return (
                              <tr key={est.estagiario_id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 py-4">
                                  <div className="flex items-center gap-3">
                                    <div className={cn(
                                      "w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 border",
                                      position === 1 ? "bg-amber-100 text-amber-600 border-amber-200" : 
                                      position === 2 ? "bg-slate-500 text-white border-slate-500" :
                                      position === 3 ? "bg-orange-100 text-orange-600 border-orange-200" :
                                      "bg-slate-50 text-slate-400 border-slate-100"
                                    )}>
                                      {position}º
                                    </div>
                                    <div className="flex flex-col">
                                      <div className="flex items-center gap-1.5">
                                        <Briefcase className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                        <span className="text-[14px] font-black tracking-tight text-[#1C2643]">
                                          {formatName(est.nome)}
                                        </span>
                                        <span className="text-[10px] font-black text-slate-400 ml-1">
                                          (PJ)
                                        </span>
                                      </div>
                                      {est.supervisor && (
                                        <p className="text-[10px] font-bold text-slate-400 tracking-tighter mt-0.5">
                                          SUP: {formatName(est.supervisor)}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-slate-50/50">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-black text-[#1C2643]">{est.approvedTicketsCount || 0}</span>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
                                      {(est.approvedTicketsCount || 0) === 1 ? 'Chamado' : 'Chamados'}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-emerald-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-black text-[#1C2643]">{formatCurrency(est.totalPaid)}</span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: (est as any)._sourcePersonId || est.estagiario_id,
                                          personName: est.nome,
                                          category: 'paid',
                                          categoryLabel: 'Produção (Pagos)'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countPaid} {est.countPaid === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-orange-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className="text-[14px] font-bold text-orange-600">{formatCurrency(est.totalInProcess)}</span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: (est as any)._sourcePersonId || est.estagiario_id,
                                          personName: est.nome,
                                          category: 'in_process',
                                          categoryLabel: 'Em Andamento'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-orange-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countInProcess} {est.countInProcess === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-right bg-blue-100/25">
                                  <div className="flex flex-col items-end">
                                    <span className={cn(
                                      "text-[14px] font-bold",
                                      est.totalToday > 0 ? "text-blue-600" : "text-slate-400"
                                    )}>
                                      {formatCurrency(est.totalToday)}
                                    </span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenRankingModal({
                                          personId: (est as any)._sourcePersonId || est.estagiario_id,
                                          personName: est.nome,
                                          category: 'today',
                                          categoryLabel: 'Digitadas Hoje'
                                        });
                                      }}
                                      className="text-[10px] font-bold text-slate-500 hover:text-blue-700 hover:underline cursor-pointer uppercase tracking-tighter transition-colors"
                                      title="Clique para ver contratos"
                                    >
                                      {est.countToday} {est.countToday === 1 ? 'Contrato' : 'Contratos'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </DashboardCard>
                </motion.div>
              )}
            </div>
          )
        })()}
      </div>

      {rankingModalParams && (
        <RankingContractsModal
          isOpen={!!rankingModalParams}
          onClose={() => setRankingModalParams(null)}
          params={rankingModalParams}
        />
      )}

      {/* MODAL DE ANIVERSARIANTES DO MÊS */}
      {isBirthdayModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-5 bg-[#1C2643] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 backdrop-blur-md flex items-center justify-center text-rose-300 shrink-0 border border-rose-500/30">
                  <Cake className="w-5 h-5 text-rose-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black uppercase tracking-tight">
                    Aniversariantes do Mês
                  </h3>
                  <p className="text-xs text-slate-300 font-medium">
                    Colaboradores que fazem aniversário este mês
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsBirthdayModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Bar */}
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar colaborador por nome, cargo ou regime..."
                  value={birthdaySearchTerm}
                  onChange={(e) => setBirthdaySearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1C2643]/20 focus:border-[#1C2643] font-medium"
                />
              </div>
            </div>

            {/* Content list */}
            <div className="p-6 overflow-y-auto space-y-3 flex-1">
              {(() => {
                const filtered = birthdayList.filter((person) => {
                  if (!birthdaySearchTerm.trim()) return true
                  const q = birthdaySearchTerm.toLowerCase()
                  return (
                    person.name.toLowerCase().includes(q) ||
                    person.role.toLowerCase().includes(q) ||
                    person.locationType.toLowerCase().includes(q)
                  )
                })

                if (filtered.length === 0) {
                  return (
                    <div className="py-12 text-center flex flex-col items-center justify-center space-y-2">
                      <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center text-rose-500">
                        <Cake className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-700">
                        Nenhum aniversariante encontrado
                      </p>
                      <p className="text-xs text-slate-400 max-w-xs">
                        {birthdaySearchTerm
                          ? "Nenhum resultado corresponde aos termos da busca."
                          : "Não há colaboradores aniversariantes cadastrados para este mês."}
                      </p>
                    </div>
                  )
                }

                return (
                  <div className="space-y-3">
                    {filtered.map((person) => (
                      <div
                        key={person.id}
                        onClick={() => handleOpenMessageForColab(person)}
                        className="p-4 rounded-xl border border-slate-150 bg-white hover:border-rose-400 hover:shadow-md hover:scale-[1.008] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
                        title="Clique para enviar mensagem de celebração do RH"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center font-black text-sm shrink-0 border border-rose-200 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                            {person.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-slate-800 group-hover:text-rose-700 transition-colors">
                                {person.name}
                              </h4>
                              <span
                                className={cn(
                                   "text-[10px] font-black uppercase px-2 py-0.5 rounded-full",
                                   person.locationType === "Home Office"
                                     ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                     : "bg-blue-50 text-blue-700 border border-blue-200"
                                )}
                              >
                                {person.locationType}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">
                              {person.role}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 justify-between sm:justify-end">
                          <div className="px-3.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200/60 text-right shrink-0 flex items-center gap-2">
                            <Cake className="w-4 h-4 text-rose-500" />
                            <div>
                              <span className="text-[9px] font-bold text-rose-600/80 uppercase tracking-widest block leading-none">
                                Aniversário
                              </span>
                              <span className="text-xs font-black text-rose-700 leading-none">
                                {person.birthDate}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-slate-500">
                Total: {birthdayList.length} {birthdayList.length === 1 ? "aniversariante" : "aniversariantes"}
              </span>
              <button
                type="button"
                onClick={() => setIsBirthdayModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ANIVERSARIANTES DE TEMPO DE EMPRESA */}
      {isTenureModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-5 bg-[#1C2643] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white shrink-0 border border-white/20">
                  <Award className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black uppercase tracking-tight">
                    Aniversariantes de Tempo Empresa
                  </h3>
                  <p className="text-xs text-slate-300 font-medium">
                    Colaboradores completando 1 ou mais anos de casa este mês
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsTenureModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Bar */}
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar colaborador por nome, cargo ou regime..."
                  value={tenureSearchTerm}
                  onChange={(e) => setTenureSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1C2643]/20 focus:border-[#1C2643] font-medium"
                />
              </div>
            </div>

            {/* Content list */}
            <div className="p-6 overflow-y-auto space-y-3 flex-1">
              {(() => {
                const filtered = tenureAnniversaryList.filter((person) => {
                  if (!tenureSearchTerm.trim()) return true
                  const q = tenureSearchTerm.toLowerCase()
                  return (
                    person.name.toLowerCase().includes(q) ||
                    person.role.toLowerCase().includes(q) ||
                    person.locationType.toLowerCase().includes(q)
                  )
                })

                if (filtered.length === 0) {
                  return (
                    <div className="py-12 text-center flex flex-col items-center justify-center space-y-2">
                      <div className="w-12 h-12 rounded-full bg-[#1C2643]/10 flex items-center justify-center text-[#1C2643]">
                        <Award className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-700">
                        Nenhum colaborador encontrado
                      </p>
                      <p className="text-xs text-slate-400 max-w-xs">
                        {tenureSearchTerm
                          ? "Nenhum resultado corresponde aos termos da busca."
                          : "Não há colaboradores completando tempo de empresa este mês."}
                      </p>
                    </div>
                  )
                }

                return (
                  <div className="space-y-3">
                    {filtered.map((person) => (
                      <div
                        key={person.id}
                        onClick={() => handleOpenMessageForColab(person)}
                        className="p-4 rounded-xl border border-slate-150 bg-white hover:border-[#1C2643] hover:shadow-md hover:scale-[1.008] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
                        title="Clique para enviar mensagem de celebração do RH"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#1C2643]/10 text-[#1C2643] flex items-center justify-center font-black text-sm shrink-0 border border-[#1C2643]/20">
                            {person.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-slate-800">
                                {person.name}
                              </h4>
                              <span
                                className={cn(
                                  "text-[10px] font-black uppercase px-2 py-0.5 rounded-full",
                                  person.locationType === "Home Office"
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                )}
                              >
                                {person.locationType}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">
                              {person.role}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 justify-between sm:justify-end">
                          <div className="text-left sm:text-right">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                              Data de Admissão
                            </span>
                            <span className="text-xs font-bold text-slate-700">
                              {person.admissionDate}
                            </span>
                          </div>

                          <div className="px-3 py-1.5 rounded-lg bg-[#1C2643]/10 border border-[#1C2643]/20 text-right shrink-0">
                            <span className="text-[10px] font-bold text-[#1C2643] uppercase tracking-widest block leading-none">
                              Tempo de Casa
                            </span>
                            <span className="text-xs font-black text-[#1C2643] leading-none">
                              {person.yearsCompleted} {person.yearsCompleted === 1 ? "Ano" : "Anos"}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-slate-500">
                Total: {tenureAnniversaryList.length} {tenureAnniversaryList.length === 1 ? "colaborador" : "colaboradores"}
              </span>
              <button
                type="button"
                onClick={() => setIsTenureModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL DE MENSAGEM DO RH A PARTIR DO CLIQUE NO COLABORADOR */}
      {isMessagingModalOpen && (
        <RHMessagingModal
          isOpen={isMessagingModalOpen}
          onClose={() => {
            setIsMessagingModalOpen(false)
            setSelectedColabForMessage(null)
          }}
          initialUserId={selectedColabForMessage?.id}
          initialUserName={selectedColabForMessage?.name}
        />
      )}
    </div>
  )
}
