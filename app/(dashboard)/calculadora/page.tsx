"use client"

import { useState, useMemo, useEffect, useRef } from "react"
import { 
  Calculator, 
  DollarSign, 
  Percent, 
  Calendar, 
  FileText, 
  Share2, 
  Save, 
  Table as TableIcon, 
  ChevronRight, 
  ArrowLeftRight, 
  ArrowLeft,
  HelpCircle,
  Download,
  Printer,
  CheckCircle2,
  Info,
  Pencil,
  Crown,
  Sparkles,
  Receipt,
  LayoutGrid,
  Handshake,
  Plus,
  Trash2,
  Target,
  BarChart3,
  Coins,
  PiggyBank,
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp
} from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/context/auth-context"
import { cn } from "@/lib/utils"
import { supabase } from "@/lib/supabase"
import { toPng } from "html-to-image"
import { uploadCommercialProposalToStorage } from "@/lib/propostas-comerciais-storage"
import { Header } from "@/components/layout/header"

// Helper function to format BRL currency
function formatBRL(val: number): string {
  if (isNaN(val) || !isFinite(val)) return "R$ 0,00"
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(val)
}

// Helper function to format percentage
function formatPercent(val: number, maxDecimals = 4): string {
  if (isNaN(val) || !isFinite(val)) return "0,00%"
  return (val * 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDecimals
  }) + "%"
}

// Helper function to mask middle 6 digits of CPF (e.g., 000.***.***-00)
function formatMaskedCPF(rawCpf?: string): string {
  if (!rawCpf) return ""
  const digits = rawCpf.replace(/\D/g, "")
  if (digits.length >= 11) {
    const d = digits.substring(0, 11)
    return `${d.substring(0, 3)}.***.***-${d.substring(9, 11)}`
  }
  if (digits.length >= 3) {
    const end = digits.length > 3 ? digits.substring(digits.length - 2) : "**"
    return `${digits.substring(0, 3)}.***.***-${end}`
  }
  return rawCpf.replace(/^(\d{3})\.?\d{3}\.?\d{3}-?(\d{2})$/, "$1.***.***-$2")
}

function getComparativoTitularInfo(params: {
  clienteNome: string
  passedClientNome?: string
  passedClientCpf?: string
  passedMatricula?: string
  passedClientMatricula?: string
  passedOrgao?: string
  passedClientOrgao?: string
}) {
  const rawCpfDigits = String(params.passedClientCpf || "").replace(/\D/g, "")
  const titularCpf = rawCpfDigits.length === 11
    ? `${rawCpfDigits.substring(0, 3)}.***.***-**`
    : rawCpfDigits.length > 0
      ? `${rawCpfDigits.substring(0, 3)}${"*".repeat(Math.max(0, rawCpfDigits.length - 3))}`
      : "---"

  const rawNome = (params.clienteNome.trim() || params.passedClientNome || "Não informado").trim()
  const nomeParts = rawNome.split(/\s+/).filter(Boolean)
  const titularNome = rawNome === "Não informado" || nomeParts.length <= 1
    ? rawNome
    : [...nomeParts.slice(0, -1), "*".repeat(nomeParts[nomeParts.length - 1].length)].join(" ")

  const rawMatricula = (params.passedMatricula && params.passedMatricula !== "---"
    ? params.passedMatricula
    : (params.passedClientMatricula || "---")).trim()
  const lastMatriculaDigitIdx = rawMatricula.search(/\d(?!.*\d)/)
  const titularMatricula = lastMatriculaDigitIdx === -1
    ? rawMatricula
    : rawMatricula.slice(0, lastMatriculaDigitIdx).replace(/\d/g, "*") + rawMatricula.slice(lastMatriculaDigitIdx)

  const titularOrgao = (params.passedOrgao && params.passedOrgao !== "NÃO INFORMADO"
    ? params.passedOrgao
    : (params.passedClientOrgao || params.passedOrgao || "---")).trim()

  return { titularNome, titularCpf, titularMatricula, titularOrgao }
}

// Helper function to parse financial input strings with dots, commas, or integers (e.g. 50.000,00; 50000,00; 50000; 50000.00)
function parseFormattedFloat(val: string | number | undefined | null): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (!val) return 0
  let str = String(val).trim().replace(/^R\$\s?/, '')
  if (!str) return 0

  if (str.includes('.') && str.includes(',')) {
    str = str.replace(/\./g, '').replace(',', '.')
  } else if (str.includes(',')) {
    str = str.replace(',', '.')
  } else if (str.includes('.')) {
    const parts = str.split('.')
    if (parts.length > 2) {
      str = str.replace(/\./g, '')
    } else {
      if (parts[1].length === 3 && parts[0].length <= 3) {
        str = str.replace('.', '')
      }
    }
  }

  const num = parseFloat(str)
  return isNaN(num) ? 0 : num
}

// Solver for implicit monthly interest rate 'i' in Price table:
// PMT = PV * [ i * (1 + i)^n ] / [ (1 + i)^n - 1 ]
function calculateImplicitRate(pv: number, pmt: number, n: number): number {
  if (pv <= 0 || pmt <= 0 || n <= 0) return 0
  
  // Simple check: total payments PMT * n must be > PV
  if (pmt * n <= pv) return 0

  let rate = 0.015 // initial guess 1.5% a.m.
  const maxIterations = 100
  const tolerance = 1e-7

  for (let iter = 0; iter < maxIterations; iter++) {
    const compound = Math.pow(1 + rate, n)
    const num = rate * compound
    const den = compound - 1
    const f = pv * (num / den) - pmt

    if (Math.abs(f) < tolerance) {
      break
    }

    // Derivative f'(rate)
    const dCompound = n * Math.pow(1 + rate, n - 1)
    const dNum = compound + rate * dCompound
    const dDen = dCompound
    const df = pv * ((dNum * den - num * dDen) / (den * den))

    if (Math.abs(df) < 1e-12) break
    const nextRate = rate - f / df

    if (nextRate <= 0) {
      rate = rate / 2
    } else {
      rate = nextRate
    }
  }

  return rate
}

interface DynamicAmortMonth {
  month: number;
  fixedParcela: number;
  amortNums: number[];
  amortVals: number[];
  sumAmortVals: number;
  totalMes: number;
}

function calculateDynamicAmortizationPlan(
  prazoTotal: number,
  term: number,
  parcela: number,
  rateForAmort: number = 0.05,
  graceMonths: number = 0
): DynamicAmortMonth[] {
  if (term <= 0 || parcela <= 0) {
    return []
  }

  if (prazoTotal <= term) {
    const rows: DynamicAmortMonth[] = []
    for (let m = 1; m <= term; m++) {
      rows.push({
        month: m,
        fixedParcela: parcela,
        amortNums: [],
        amortVals: [],
        sumAmortVals: 0,
        totalMes: parcela
      })
    }
    return rows
  }

  // Pre-calculate present value for each back installment from prazoTotal down to (term + 1)
  // e.g. for prazoTotal=96 and term=24, installments 96 down to 25
  const amortInstallments: { num: number; val: number }[] = []
  for (let k = prazoTotal; k > term; k--) {
    const val = Math.max(0, parcela / Math.pow(1 + rateForAmort, k))
    amortInstallments.push({ num: k, val })
  }

  const N = amortInstallments.length
  const actualGraceMonths = (graceMonths > 0 && term > graceMonths) ? graceMonths : 0
  const T = term - actualGraceMonths

  const schedule: DynamicAmortMonth[] = []

  // Add initial grace months (if any) with fixed parcela only
  for (let m = 1; m <= actualGraceMonths; m++) {
    schedule.push({
      month: m,
      fixedParcela: parcela,
      amortNums: [],
      amortVals: [],
      sumAmortVals: 0,
      totalMes: parcela
    })
  }

  if (N === 0 || T <= 0) {
    for (let m = actualGraceMonths + 1; m <= term; m++) {
      schedule.push({
        month: m,
        fixedParcela: parcela,
        amortNums: [],
        amortVals: [],
        sumAmortVals: 0,
        totalMes: parcela
      })
    }
    return schedule
  }

  // If N < T (fewer installments than active months) or simple edge case
  if (N < T) {
    for (let m = 1; m <= T; m++) {
      const monthNums: number[] = []
      const monthVals: number[] = []
      let monthSum = 0

      if (m - 1 < N) {
        monthNums.push(amortInstallments[m - 1].num)
        monthVals.push(amortInstallments[m - 1].val)
        monthSum += amortInstallments[m - 1].val
      }

      schedule.push({
        month: actualGraceMonths + m,
        fixedParcela: parcela,
        amortNums: monthNums,
        amortVals: monthVals,
        sumAmortVals: monthSum,
        totalMes: parcela + monthSum
      })
    }
    return schedule
  }

  // Prefix sums of installment values: P[i] = sum of first i installments
  const P = new Float64Array(N + 1)
  for (let i = 0; i < N; i++) {
    P[i + 1] = P[i] + amortInstallments[i].val
  }

  const totalAmortSum = P[N]
  const targetMonthlyAmort = totalAmortSum / T

  // Dynamic Programming optimization to partition N installments into T active months
  // Objective 1 (Primary): Minimize the maximum monthly Total (or max monthly amort sum)
  // Objective 2 (Secondary): Minimize the sum of squared deviations from the ideal average
  interface DPState {
    maxPeak: number;
    sumSqDiff: number;
    prevIndex: number;
  }

  const dp: (DPState | null)[][] = Array.from({ length: T + 1 }, () => Array(N + 1).fill(null))

  // Base case: Month 1 of active distribution
  for (let i = 1; i <= N - (T - 1); i++) {
    const sumVal = P[i]
    dp[1][i] = {
      maxPeak: sumVal,
      sumSqDiff: Math.pow(sumVal - targetMonthlyAmort, 2),
      prevIndex: 0
    }
  }

  // DP Transitions: Month m = 2..T
  for (let m = 2; m <= T; m++) {
    const minI = m
    const maxI = N - (T - m)

    for (let i = minI; i <= maxI; i++) {
      const minJ = m - 1
      const maxJ = i - 1

      let bestState: DPState | null = null

      for (let j = minJ; j <= maxJ; j++) {
        const prevState = dp[m - 1][j]
        if (!prevState) continue

        const currentMonthSum = P[i] - P[j]
        const candidatePeak = Math.max(prevState.maxPeak, currentMonthSum)
        const candidateSumSq = prevState.sumSqDiff + Math.pow(currentMonthSum - targetMonthlyAmort, 2)

        if (!bestState) {
          bestState = {
            maxPeak: candidatePeak,
            sumSqDiff: candidateSumSq,
            prevIndex: j
          }
        } else {
          // Compare candidate with bestState
          const peakDiff = candidatePeak - bestState.maxPeak
          if (peakDiff < -0.01) {
            bestState = {
              maxPeak: candidatePeak,
              sumSqDiff: candidateSumSq,
              prevIndex: j
            }
          } else if (Math.abs(peakDiff) <= 0.01) {
            if (candidateSumSq < bestState.sumSqDiff) {
              bestState = {
                maxPeak: candidatePeak,
                sumSqDiff: candidateSumSq,
                prevIndex: j
              }
            }
          }
        }
      }

      dp[m][i] = bestState
    }
  }

  // Reconstruct partition boundaries
  const monthBoundaries: number[] = new Array(T + 1)
  monthBoundaries[T] = N
  let curr = N
  for (let m = T; m >= 2; m--) {
    const state = dp[m][curr]
    if (state && typeof state.prevIndex === 'number') {
      curr = state.prevIndex
      monthBoundaries[m - 1] = curr
    } else {
      curr = Math.max(0, Math.min(curr - 1, m - 1))
      monthBoundaries[m - 1] = curr
    }
  }
  monthBoundaries[0] = 0

  for (let m = 1; m <= T; m++) {
    const startIdx = Math.max(0, Math.min(N, monthBoundaries[m - 1]))
    const endIdx = Math.max(startIdx, Math.min(N, monthBoundaries[m]))

    const monthNums: number[] = []
    const monthVals: number[] = []
    let monthSum = 0

    for (let idx = startIdx; idx < endIdx; idx++) {
      if (amortInstallments[idx]) {
        monthNums.push(amortInstallments[idx].num)
        monthVals.push(amortInstallments[idx].val)
        monthSum += amortInstallments[idx].val
      }
    }

    schedule.push({
      month: actualGraceMonths + m,
      fixedParcela: parcela,
      amortNums: monthNums,
      amortVals: monthVals,
      sumAmortVals: monthSum,
      totalMes: parcela + monthSum
    })
  }

  return schedule
}

interface CalculadoraPageProps {
  clientMargins?: {
    principal: number;
    cartaoConsignado: number;
    cartaoBeneficio: number;
  };
  isEmbedded?: boolean;
  client?: any;
  orgao?: string;
  matricula?: string;
  onProposalSaved?: () => void;
}

export default function CalculadoraPage({ clientMargins, isEmbedded, client: passedClient, orgao: passedOrgao, matricula: passedMatricula, onProposalSaved }: CalculadoraPageProps = {}) {
  const { perfil, isAdmin, isSupervisor, isDeveloper } = useAuth()
  const canChangeTheme = Boolean(isAdmin || isSupervisor || isDeveloper || perfil?.role === 'Administrador' || perfil?.role === 'Supervisor')
  const [resultTheme, setResultTheme] = useState<'clean' | 'vip' | 'ticket' | 'compact'>('clean')

  const [clienteNome, setClienteNome] = useState<string>(passedClient?.nome || "")
  const lastSavedProposalRef = useRef<{ key: string; time: number } | null>(null)

  useEffect(() => {
    if (passedClient?.nome) {
      setClienteNome(passedClient.nome)
    }
  }, [passedClient?.nome])

  useEffect(() => {
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("calculator_proposals_channel") : null;

    const saveProposal = async (proposalData: any) => {
      try {
        const cleanCpf = proposalData.cliente_cpf ? String(proposalData.cliente_cpf).replace(/\D/g, "") : (passedClient?.cpf ? String(passedClient.cpf).replace(/\D/g, "") : "");
        const nome = proposalData.cliente_nome || passedClient?.nome || "";
        const valContrato = Number(proposalData.valor_contrato) || 0;
        const prazo = Number(proposalData.prazo_estrategia) || 0;
        const pmMedia = Number(proposalData.parcela_media) || 0;
        const taxa = Number(proposalData.taxa_am) || 0;

        const dedupeKey = `${cleanCpf}_${nome}_${valContrato}_${prazo}_${pmMedia}_${taxa}`;
        const now = Date.now();

        if (lastSavedProposalRef.current && lastSavedProposalRef.current.key === dedupeKey && (now - lastSavedProposalRef.current.time) < 4000) {
          return;
        }

        lastSavedProposalRef.current = { key: dedupeKey, time: now };

        const { data: authData } = await supabase.auth.getUser();
        const activeUser = authData?.user;

        let finalArquivoUrl = proposalData.arquivo_url || null;
        if (typeof finalArquivoUrl === "string" && finalArquivoUrl.startsWith("data:")) {
          const uploadedUrl = await uploadCommercialProposalToStorage({
            dataUrlOrBlob: finalArquivoUrl,
            format: (proposalData.tipo_arquivo || "PDF").toLowerCase(),
            model: "calculadora",
          });
          if (uploadedUrl) {
            finalArquivoUrl = uploadedUrl;
          }
        }

        const payloadToInsert = {
          cliente_cpf: cleanCpf,
          cliente_nome: nome,
          user_id: activeUser?.id || null,
          user_nome: perfil?.nome || "",
          user_email: activeUser?.email || perfil?.email || "",
          telefone_consultor: (perfil as any)?.telefone || "",
          valor_contrato: valContrato,
          prazo_estrategia: prazo,
          parcela_media: pmMedia,
          taxa_am: taxa,
          tipo_arquivo: proposalData.tipo_arquivo || "PDF",
          arquivo_url: finalArquivoUrl
        };

        const { error } = await supabase
          .from("historico_proposta_comercial_calculadora")
          .insert(payloadToInsert);

        if (error) {
          console.error("Erro ao salvar no Supabase (historico_proposta_comercial_calculadora):", error);
        } else {
          if (onProposalSaved) {
            onProposalSaved();
          }
        }
      } catch (err) {
        console.error("Erro ao salvar histórico de proposta calculadora:", err);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "SAVE_CALCULATOR_PROPOSAL") {
        saveProposal(event.data.payload);
      }
    };

    window.addEventListener("message", handleMessage);

    if (channel) {
      channel.onmessage = (event) => {
        if (event.data && event.data.type === "SAVE_CALCULATOR_PROPOSAL") {
          saveProposal(event.data.payload);
        }
      };
    }

    (window as any).saveCalculatorProposal = saveProposal;

    return () => {
      window.removeEventListener("message", handleMessage);
      if (channel) channel.close();
    };
  }, [perfil, onProposalSaved, passedClient]);

  // Active view state
  const [activeTab, setActiveTab] = useState<string>("liberacao")

  // Premissas Inputs
  const [parcelaInput, setParcelaInput] = useState<string>("")
  const parcela = useMemo(() => parseFormattedFloat(parcelaInput), [parcelaInput])

  const [coeficienteInput, setCoeficienteInput] = useState<string>("")
  const coeficiente = useMemo(() => parseFormattedFloat(coeficienteInput), [coeficienteInput])

  const [prazoInput, setPrazoInput] = useState<string>("")
  const prazo = useMemo(() => parseFormattedFloat(prazoInput), [prazoInput])

  const [iofPercent, setIofPercent] = useState<number>(5)
  const [valorBolsoInput, setValorBolsoInput] = useState<string>("")
  const valorBolso = useMemo(() => parseFormattedFloat(valorBolsoInput), [valorBolsoInput])
  const [valorLiberadoInput, setValorLiberadoInput] = useState<string>("")

  // Selected plan term in grid
  const [selectedPlanTerm, setSelectedPlanTerm] = useState<number | null>(null)

  // Modals state for Plano de Amortização
  const [showPlanModal, setShowPlanModal] = useState<boolean>(false)
  const [showChangePlanModal, setShowChangePlanModal] = useState<boolean>(false)

  // Show full summary modal state
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false)

  // Modals state for Comparativo de Planos
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false)
  const [selectedCompareTerms, setSelectedCompareTerms] = useState<number[]>([24, 48, 72])
  const [compareWarning, setCompareWarning] = useState<string | null>(null)
  const [compareMode, setCompareMode] = useState<"planos" | "comparativo_b" | "comparativo_b_supervisor">("planos")
  const [compareStyle, setCompareStyle] = useState<1 | 2 | 3>(1)
  const [isGeneratingComparativoB, setIsGeneratingComparativoB] = useState<boolean>(false)
  const comparativoBRef = useRef<HTMLDivElement | null>(null)
  const [comparativoBHeight, setComparativoBHeight] = useState<number>(0)

  type CompareCardTheme = {
    cardBorder: string
    cardTopAccent?: string
    cardBg: string
    headerBg: string
    headerBorderBottom: string
    headerTitleColor: string
    headerSubColor: string
    badgeText?: string
    badgeBg?: string
    badgeColor?: string
    badgeBorder?: string
    dividerColor: string
    labelColor: string
    releasedValueColor: string
    valueColor: string
    economyBg: string
    economyBorder: string
    economyLabelColor: string
    economyValueColor: string
    footerBg?: string
    footerBorderTop?: string
    footerLabelColor?: string
    footerValueColor?: string
  }

  const COMPARE_CARD_STYLES: Record<1 | 2 | 3, CompareCardTheme & {
    label: string
    swatch: string
    pdfAccentColor: string
    pdfAvatarBg: string
    pdfAvatarColor: string
    pdfAvatarBorder: string
  }> = {
    1: {
      label: "Estilo 1",
      swatch: "#0F172A",
      cardBorder: "#0F172A",
      cardBg: "#FFFFFF",
      headerBg: "#0F172A",
      headerBorderBottom: "none",
      headerTitleColor: "#00D492",
      headerSubColor: "#94A3B8",
      dividerColor: "#F1F5F9",
      labelColor: "#64748B",
      releasedValueColor: "#00D492",
      valueColor: "#0F172A",
      economyBg: "#ECFDF5",
      economyBorder: "#A7F3D0",
      economyLabelColor: "#065F46",
      economyValueColor: "#059669",
      pdfAccentColor: "#00D492",
      pdfAvatarBg: "#00D492",
      pdfAvatarColor: "#0F172A",
      pdfAvatarBorder: "none"
    },
    2: {
      label: "Estilo 2",
      swatch: "#EC6A00",
      cardBorder: "#E5E7EB",
      cardBg: "#FFFFFF",
      headerBg: "linear-gradient(135deg, #BA3B00 0%, #DF5800 58%, #EC6A00 100%)",
      headerBorderBottom: "none",
      headerTitleColor: "#FFFFFF",
      headerSubColor: "#FFF3E6",
      dividerColor: "#EAECEF",
      labelColor: "#475569",
      releasedValueColor: "#D64B00",
      valueColor: "#111827",
      economyBg: "#FFF3E3",
      economyBorder: "transparent",
      economyLabelColor: "#D64B00",
      economyValueColor: "#D64B00",
      pdfAccentColor: "#EC6A00",
      pdfAvatarBg: "#EC6A00",
      pdfAvatarColor: "#FFFFFF",
      pdfAvatarBorder: "2px solid #BA3B00"
    },
    3: {
      label: "Estilo 3",
      swatch: "#285575",
      cardBorder: "#E4E8EC",
      cardBg: "#FFFFFF",
      headerBg: "#285575",
      headerBorderBottom: "none",
      headerTitleColor: "#FFFFFF",
      headerSubColor: "#D6E2EC",
      dividerColor: "#E4E8EC",
      labelColor: "#344152",
      releasedValueColor: "#285575",
      valueColor: "#182534",
      economyBg: "#F4F7FA",
      economyBorder: "#E4E8EC",
      economyLabelColor: "#285575",
      economyValueColor: "#285575",
      footerBg: "#1C3D57",
      footerBorderTop: "none",
      footerLabelColor: "#D6E2EC",
      footerValueColor: "#FFFFFF",
      pdfAccentColor: "#285575",
      pdfAvatarBg: "#285575",
      pdfAvatarColor: "#FFFFFF",
      pdfAvatarBorder: "2px solid #1C3D57"
    }
  }

  const getCompareCardTheme = (
    styleId: 1 | 2 | 3,
    planTerm: number,
    index: number,
    allPlans: Array<{ term: number }>
  ): CompareCardTheme => {
    if (styleId === 1) return COMPARE_CARD_STYLES[1]

    if (styleId === 2) {
      if (index === 0) {
        return COMPARE_CARD_STYLES[2]
      }
      if (index === 1) {
        return {
          cardBorder: "#E5E7EB",
          cardBg: "#FFFFFF",
          headerBg: "linear-gradient(135deg, #D95300 0%, #F26B00 58%, #FF7B00 100%)",
          headerBorderBottom: "none",
          headerTitleColor: "#FFFFFF",
          headerSubColor: "#FFF3E6",
          dividerColor: "#EAECEF",
          labelColor: "#475569",
          releasedValueColor: "#F26300",
          valueColor: "#111827",
          economyBg: "#FFF3E3",
          economyBorder: "transparent",
          economyLabelColor: "#F26300",
          economyValueColor: "#F26300"
        }
      }
      return {
        cardBorder: "#E5E7EB",
        cardBg: "#FFFFFF",
        headerBg: "linear-gradient(135deg, #E87400 0%, #F78E1E 58%, #FFA52E 100%)",
        headerBorderBottom: "none",
        headerTitleColor: "#FFFFFF",
        headerSubColor: "#FFF3E6",
        dividerColor: "#EAECEF",
        labelColor: "#475569",
        releasedValueColor: "#F77B00",
        valueColor: "#111827",
        economyBg: "#FFF3E3",
        economyBorder: "transparent",
        economyLabelColor: "#F77B00",
        economyValueColor: "#F77B00"
      }
    }

    // Estilo 3: 1º Azul institucional (#285575 / #1C3D57), 2º Verde-petróleo (#226B60 / #184D45), 3º Azul-acinzentado (#45566B / #303E50)
    if (index === 0) {
      return COMPARE_CARD_STYLES[3]
    }
    if (index === 1) {
      return {
        cardBorder: "#E4E8EC",
        cardBg: "#FFFFFF",
        headerBg: "#226B60",
        headerBorderBottom: "none",
        headerTitleColor: "#FFFFFF",
        headerSubColor: "#D4EAE5",
        dividerColor: "#E4E8EC",
        labelColor: "#344152",
        releasedValueColor: "#226B60",
        valueColor: "#182534",
        economyBg: "#F3F8F7",
        economyBorder: "#E4E8EC",
        economyLabelColor: "#226B60",
        economyValueColor: "#226B60",
        footerBg: "#184D45",
        footerBorderTop: "none",
        footerLabelColor: "#D4EAE5",
        footerValueColor: "#FFFFFF"
      }
    }
    return {
      cardBorder: "#E4E8EC",
      cardBg: "#FFFFFF",
      headerBg: "#45566B",
      headerBorderBottom: "none",
      headerTitleColor: "#FFFFFF",
      headerSubColor: "#DCE2EA",
      dividerColor: "#E4E8EC",
      labelColor: "#344152",
      releasedValueColor: "#45566B",
      valueColor: "#182534",
      economyBg: "#F4F6F8",
      economyBorder: "#E4E8EC",
      economyLabelColor: "#45566B",
      economyValueColor: "#45566B",
      footerBg: "#303E50",
      footerBorderTop: "none",
      footerLabelColor: "#DCE2EA",
      footerValueColor: "#FFFFFF"
    }
  }

  useEffect(() => {
    const isComparativoBMode = compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor"
    if (!showCompareModal || !isComparativoBMode || !comparativoBRef.current) return
    const el = comparativoBRef.current
    const updateHeight = () => {
      const h = el.offsetHeight
      if (h > 0) setComparativoBHeight((prev) => (prev !== h ? h : prev))
    }
    updateHeight()
    const ro = new ResizeObserver(updateHeight)
    ro.observe(el)
    return () => ro.disconnect()
  }, [showCompareModal, compareMode])

  // Portabilidade da Liberação Inputs & State
  const [novaTaxaInput, setNovaTaxaInput] = useState<string>("")
  const [novoPrazoInput, setNovoPrazoInput] = useState<string>("")
  const [amortizacaoPosPort, setAmortizacaoPosPort] = useState<boolean>(false)
  const [valorClientePortInput, setValorClientePortInput] = useState<string>("")

  const novaTaxaDecimal = useMemo(() => parseFormattedFloat(novaTaxaInput) / 100, [novaTaxaInput])
  const novoPrazo = useMemo(() => parseFormattedFloat(novoPrazoInput), [novoPrazoInput])
  const valorClientePort = useMemo(() => parseFormattedFloat(valorClientePortInput), [valorClientePortInput])

  // Calculadora do Cidadão (BACEN) State
  const [cidadaoPvInput, setCidadaoPvInput] = useState<string>("")
  const [cidadaoPmtInput, setCidadaoPmtInput] = useState<string>("")
  const [cidadaoPrazoInput, setCidadaoPrazoInput] = useState<string>("")
  const [cidadaoTaxaInput, setCidadaoTaxaInput] = useState<string>("")

  // Aba Quitação State
  const [quitacaoContratos, setQuitacaoContratos] = useState<Array<{
    id: string
    parcelaInput: string
    prazoInput: string
    saldoInput: string
  }>>([
    { id: "quit-1", parcelaInput: "", prazoInput: "", saldoInput: "" }
  ])
  const [quitacaoParcelaOtimizadaInput, setQuitacaoParcelaOtimizadaInput] = useState<string>("")
  const [quitacaoDuracaoInput, setQuitacaoDuracaoInput] = useState<string>("")
  const [quitacaoTrocoInput, setQuitacaoTrocoInput] = useState<string>("")
  const [showQuitacaoCondicoesCompletas, setShowQuitacaoCondicoesCompletas] = useState<boolean>(false)
  const [showQuitacaoLogo, setShowQuitacaoLogo] = useState<boolean>(true)
  const [isGeneratingQuitacaoImg, setIsGeneratingQuitacaoImg] = useState<boolean>(false)
  const quitacaoImageRef = useRef<HTMLDivElement | null>(null)
  const quitacaoPreviewOuterRef = useRef<HTMLDivElement | null>(null)
  const [quitacaoPreviewScale, setQuitacaoPreviewScale] = useState<number>(0.6)
  const [quitacaoImageHeight, setQuitacaoImageHeight] = useState<number>(0)

  const parseQuitacaoInput = (val: string | number | undefined | null): number => {
    if (typeof val === "number") return isNaN(val) || !isFinite(val) ? 0 : Math.max(0, val)
    if (!val) return 0
    let str = String(val).replace(/[^\d.,]/g, "").trim()
    if (!str) return 0

    const lastComma = str.lastIndexOf(",")
    const lastDot = str.lastIndexOf(".")

    if (lastComma !== -1 && lastDot !== -1) {
      if (lastComma > lastDot) {
        str = str.replace(/\./g, "").replace(",", ".")
      } else {
        str = str.replace(/,/g, "")
      }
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
    return isNaN(num) || !isFinite(num) ? 0 : Math.max(0, num)
  }

  const quitacaoStats = useMemo(() => {
    const parsedContracts = quitacaoContratos.map((c) => {
      const parcelaAtual = parseQuitacaoInput(c.parcelaInput)
      const prazoRestante = parseQuitacaoInput(c.prazoInput)
      const saldoDevedor = parseQuitacaoInput(c.saldoInput)
      return {
        ...c,
        parcelaAtual,
        prazoRestante,
        saldoDevedor,
        totalContrato: parcelaAtual * prazoRestante
      }
    })

    const parcelaTotalAtual = parsedContracts.reduce((acc, c) => acc + c.parcelaAtual, 0)
    const saldoDevedorTotalAtual = parsedContracts.reduce((acc, c) => acc + c.saldoDevedor, 0)
    const totalAPagarAtual = parsedContracts.reduce((acc, c) => acc + c.totalContrato, 0)

    const contratosComPrazo = parsedContracts.filter((c) => c.prazoRestante > 0)
    const prazoMedioAtual = contratosComPrazo.length > 0
      ? contratosComPrazo.reduce((acc, c) => acc + c.prazoRestante, 0) / contratosComPrazo.length
      : 0

    const parcelaOtimizada = parseQuitacaoInput(quitacaoParcelaOtimizadaInput)
    const duracaoProposta = parseQuitacaoInput(quitacaoDuracaoInput)
    const trocoEmMaos = parseQuitacaoInput(quitacaoTrocoInput)
    const totalAPagarProposta = parcelaOtimizada * duracaoProposta

    const hasSituacaoAtual = parcelaTotalAtual > 0 || prazoMedioAtual > 0 || saldoDevedorTotalAtual > 0
    const hasProposta = parcelaOtimizada > 0 && duracaoProposta > 0
    const hasComparison = hasSituacaoAtual && hasProposta

    const economiaParcela = hasComparison ? parcelaTotalAtual - parcelaOtimizada : 0
    const reducaoPrazo = hasComparison ? prazoMedioAtual - duracaoProposta : 0
    const economiaTotal = hasComparison ? totalAPagarAtual - totalAPagarProposta : 0

    const hasVantagemParcela = hasComparison && economiaParcela > 0.005
    const hasVantagemPrazo = hasComparison && reducaoPrazo > 0.001
    const hasVantagemTotal = hasComparison && economiaTotal > 0.005

    const vantagensCount =
      (hasVantagemParcela ? 1 : 0) +
      (hasVantagemPrazo ? 1 : 0) +
      (hasVantagemTotal ? 1 : 0)

    const formatMesesValue = (val: number) => {
      if (!isFinite(val) || isNaN(val)) return "0 meses"
      const roundedInt = Math.round(val)
      if (Math.abs(val - roundedInt) < 0.05) {
        return `${roundedInt} ${Math.abs(roundedInt) === 1 ? "mês" : "meses"}`
      }
      return `${val.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} meses`
    }

    return {
      parsedContracts,
      parcelaTotalAtual,
      prazoMedioAtual,
      saldoDevedorTotalAtual,
      totalAPagarAtual,
      parcelaOtimizada,
      duracaoProposta,
      trocoEmMaos,
      totalAPagarProposta,
      hasSituacaoAtual,
      hasProposta,
      hasComparison,
      economiaParcela,
      reducaoPrazo,
      economiaTotal,
      hasVantagemParcela,
      hasVantagemPrazo,
      hasVantagemTotal,
      vantagensCount,
      formatMesesValue
    }
  }, [quitacaoContratos, quitacaoParcelaOtimizadaInput, quitacaoDuracaoInput, quitacaoTrocoInput])

  useEffect(() => {
    if (activeTab !== "quitacao") return
    const updateLayout = () => {
      if (quitacaoPreviewOuterRef.current) {
        const availW = quitacaoPreviewOuterRef.current.clientWidth
        if (availW > 0) {
          setQuitacaoPreviewScale(Math.min(0.6, availW / 820))
        }
      }
      if (quitacaoImageRef.current) {
        const h = Math.max(quitacaoImageRef.current.offsetHeight, quitacaoImageRef.current.scrollHeight)
        if (h > 0) setQuitacaoImageHeight((prev) => (prev !== h ? h : prev))
      }
    }
    updateLayout()
    const rafId = requestAnimationFrame(updateLayout)
    const ro = new ResizeObserver(updateLayout)
    if (quitacaoPreviewOuterRef.current) ro.observe(quitacaoPreviewOuterRef.current)
    if (quitacaoImageRef.current) ro.observe(quitacaoImageRef.current)
    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [
    activeTab,
    quitacaoTrocoInput,
    showQuitacaoLogo,
    quitacaoStats.hasComparison,
    quitacaoStats.vantagensCount,
    quitacaoStats.trocoEmMaos,
    quitacaoStats.hasVantagemParcela,
    quitacaoStats.hasVantagemPrazo,
    quitacaoStats.hasVantagemTotal
  ])

  const handleAddQuitacaoContrato = () => {
    setQuitacaoContratos((prev) => [
      ...prev,
      {
        id: `quit-${Date.now()}-${prev.length + 1}`,
        parcelaInput: "",
        prazoInput: "",
        saldoInput: ""
      }
    ])
  }

  const handleRemoveQuitacaoContrato = (id: string) => {
    setQuitacaoContratos((prev) => {
      if (prev.length <= 1) {
        return [{ id: prev[0]?.id || "quit-1", parcelaInput: "", prazoInput: "", saldoInput: "" }]
      }
      return prev.filter((item) => item.id !== id)
    })
  }

  const handleUpdateQuitacaoContrato = (
    id: string,
    field: "parcelaInput" | "prazoInput" | "saldoInput",
    value: string
  ) => {
    setQuitacaoContratos((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    )
  }

  const handleGerarImagemQuitacao = async () => {
    if (!quitacaoStats.hasComparison) {
      toast.error("Preencha os contratos atuais e a nova proposta antes de gerar a imagem.")
      return
    }
    if (quitacaoStats.vantagensCount === 0) {
      toast.error("Operação não vantajosa: nenhum dos três critérios apresentou resultado positivo.")
      return
    }
    if (!quitacaoImageRef.current || isGeneratingQuitacaoImg) return
    setIsGeneratingQuitacaoImg(true)
    try {
      await new Promise((resolve) => setTimeout(resolve, 120))
      const dataUrl = await toPng(quitacaoImageRef.current, {
        quality: 1.0,
        pixelRatio: 2,
        cacheBust: true,
        width: 820,
        height: Math.max(quitacaoImageRef.current.offsetHeight, quitacaoImageRef.current.scrollHeight),
        style: {
          transform: "none",
          margin: "0"
        }
      })
      const baseName = (clienteNome.trim() || passedClient?.nome || "quitacao")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase()
      const link = document.createElement("a")
      link.download = `proposta_quitacao_${baseName || "acerto_facil"}.png`
      link.href = dataUrl
      link.click()
      toast.success("Imagem da proposta gerada com sucesso!")
    } catch (err) {
      console.error("Erro ao gerar imagem da proposta de quitação:", err)
      toast.error("Não foi possível gerar a imagem da proposta.")
    } finally {
      setIsGeneratingQuitacaoImg(false)
    }
  }

  const cidadaoCalculo = useMemo(() => {
    const hasPv = cidadaoPvInput.trim() !== ""
    const hasPmt = cidadaoPmtInput.trim() !== ""
    const hasPrazo = cidadaoPrazoInput.trim() !== ""
    const hasTaxa = cidadaoTaxaInput.trim() !== ""

    const count = (hasPv ? 1 : 0) + (hasPmt ? 1 : 0) + (hasPrazo ? 1 : 0) + (hasTaxa ? 1 : 0)

    if (count !== 3) {
      return { status: "invalid_count" as const }
    }

    const pv = parseFormattedFloat(cidadaoPvInput)
    const pmt = parseFormattedFloat(cidadaoPmtInput)
    const n = parseFormattedFloat(cidadaoPrazoInput)
    const i_perc = parseFormattedFloat(cidadaoTaxaInput)
    const i = i_perc / 100

    if (!hasPmt) {
      if (pv <= 0 || n <= 0 || i <= 0) return { status: "error" as const }
      const compound = Math.pow(1 + i, n)
      const pmtCalc = pv * ((i * compound) / (compound - 1))
      return {
        status: "success" as const,
        label: "PARCELA ENCONTRADO",
        value: formatBRL(pmtCalc)
      }
    }

    if (!hasPv) {
      if (pmt <= 0 || n <= 0 || i <= 0) return { status: "error" as const }
      const compound = Math.pow(1 + i, n)
      const pvCalc = pmt * ((compound - 1) / (i * compound))
      return {
        status: "success" as const,
        label: "VALOR FINANCIADO / SALDO ENCONTRADO",
        value: formatBRL(pvCalc)
      }
    }

    if (!hasPrazo) {
      if (pv <= 0 || pmt <= 0 || i <= 0) return { status: "error" as const }
      if (pmt <= pv * i) return { status: "error" as const }
      const nCalc = Math.log(pmt / (pmt - pv * i)) / Math.log(1 + i)
      const nExato = nCalc.toFixed(2)
      const nArred = Math.round(nCalc)
      return {
        status: "success" as const,
        label: "PRAZO ENCONTRADO",
        value: `${nArred} meses (exato: ${nExato})`
      }
    }

    if (!hasTaxa) {
      if (pv <= 0 || pmt <= 0 || n <= 0) return { status: "error" as const }
      const iCalc = calculateImplicitRate(pv, pmt, n)
      if (iCalc <= 0) return { status: "error" as const }
      const iPerc = iCalc * 100
      const formattedRate = iPerc.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + "% a.m."
      return {
        status: "success" as const,
        label: "TAXA ENCONTRADO",
        value: formattedRate
      }
    }

    return { status: "error" as const }
  }, [cidadaoPvInput, cidadaoPmtInput, cidadaoPrazoInput, cidadaoTaxaInput])

  // Calculations:
  // 1. Valor Liberado & Contrato + IOF
  const valorLiberado = useMemo(() => {
    if (coeficiente <= 0) return 0
    return parcela / coeficiente
  }, [parcela, coeficiente])

  const contratoComIof = useMemo(() => {
    return valorLiberado * (1 + iofPercent / 100)
  }, [valorLiberado, iofPercent])

  const totalAPagar = useMemo(() => {
    return parcela * prazo
  }, [parcela, prazo])

  const totalJuros = useMemo(() => {
    return Math.max(0, totalAPagar - valorLiberado)
  }, [totalAPagar, valorLiberado])

  // 2. Taxa Implícita (i)
  const taxaImplicita = useMemo(() => {
    return calculateImplicitRate(contratoComIof, parcela, prazo)
  }, [contratoComIof, parcela, prazo])

  // 3. Price Amortization Schedule (Base do contrato)
  const tabelaPrice = useMemo(() => {
    if (contratoComIof <= 0 || taxaImplicita <= 0 || prazo <= 0) return []
    
    const rows = []
    let saldo = contratoComIof

    for (let m = 1; m <= prazo; m++) {
      const juros = saldo * taxaImplicita
      const principal = Math.min(saldo, parcela - juros)
      const novoSaldo = Math.max(0, saldo - principal)

      rows.push({
        pmtNum: m,
        parcela: parcela,
        principal: principal,
        juros: juros,
        saldoDevedor: novoSaldo,
        saldoInicial: saldo
      })

      saldo = novoSaldo
    }

    return rows
  }, [contratoComIof, taxaImplicita, parcela, prazo])

  // 5. Antecipação / Resumo Amortização (calculado com base nas parcelas do contrato original)
  const temAntecipacao = valorBolso > 0
  const resumoAmortizacao = useMemo(() => {
    if (!temAntecipacao || tabelaPrice.length === 0) {
      return null
    }

    const valorAntecipacao = Math.max(0, valorLiberado - valorBolso)

    let parcelasQuitadas = 0
    let quantoAntecipado = 0
    let remanescentes = prazo
    let acumuladoPV = 0

    for (let q = 1; q <= prazo; q++) {
      const mesContrato = prazo - q + 1
      const valPresenteParcela = taxaImplicita > 0 
        ? parcela / Math.pow(1 + taxaImplicita, mesContrato)
        : parcela

      if (acumuladoPV + valPresenteParcela <= valorAntecipacao + 0.01) {
        acumuladoPV += valPresenteParcela
        parcelasQuitadas = q
        quantoAntecipado = acumuladoPV
        remanescentes = prazo - q
      } else {
        break
      }
    }

    const saldoParaPort = Math.max(0, contratoComIof - quantoAntecipado)

    return {
      valorAntecipacao,
      quantoAntecipado,
      parcelasQuitadas,
      remanescentes,
      saldoParaPort
    }
  }, [temAntecipacao, valorLiberado, valorBolso, contratoComIof, taxaImplicita, parcela, prazo, tabelaPrice])

  // 4. Plano de Amortização (Term options: 12x, 24x, 36x, 48x, 60x, 72x, 84x, 96x, 120x)
  const planosAmortizacao = useMemo(() => {
    const roundCoef = Math.round(coeficiente * 100000) / 100000
    const isSpecialCoef = roundCoef >= 0.039 && roundCoef <= 0.0455

    const rawTerms = isSpecialCoef
      ? [12, 24, prazo]
      : [12, 24, 36, 48, 60, 72, 84, 96, 120]
    
    const terms = Array.from(new Set(rawTerms.filter(t => t > 0)))

    return terms
      .filter(t => t <= prazo)
      .map(t => {
        if (isSpecialCoef && (t === 12 || t === 24)) {
          const specialRate = t === 12 ? 0.0082 : 0.0096
          const calcParcelaMedia = t === 12 
            ? parcela * (1 + 1.0289) 
            : parcela * (1 + 0.0816)

          const calcTotalPagar = calcParcelaMedia * t

          return {
            term: t,
            taxa: specialRate,
            parcelaMedia: calcParcelaMedia,
            totalPagar: calcTotalPagar,
            invalido: false
          }
        }

        if (t === prazo) {
          return {
            term: t,
            taxa: taxaImplicita,
            parcelaMedia: parcela,
            totalPagar: parcela * t,
            invalido: false
          }
        }

        // Calculate dynamic plan minimizing max monthly total and smoothing variance
        const dynPlan = calculateDynamicAmortizationPlan(prazo, t, parcela, taxaImplicita)
        const sumTotalMes = dynPlan.reduce((acc, row) => acc + row.totalMes, 0)
        const pmtMedia = t > 0 ? sumTotalMes / t : 0
        const rateN = calculateImplicitRate(contratoComIof, pmtMedia, t)
        const tx2Dec = Math.round(rateN * 10000) / 10000

        let calcParcelaMedia = pmtMedia
        if (t !== prazo) {
          const pv = valorLiberado
          if (tx2Dec > 0 && t > 0) {
            const compound = Math.pow(1 + tx2Dec, t)
            calcParcelaMedia = pv * ((tx2Dec * compound) / (compound - 1))
          } else if (t > 0) {
            calcParcelaMedia = pv / t
          }
        }

        return {
          term: t,
          taxa: Math.max(0, rateN),
          parcelaMedia: calcParcelaMedia,
          totalPagar: calcParcelaMedia * t,
          invalido: false
        }
      })
  }, [valorLiberado, contratoComIof, taxaImplicita, parcela, prazo, totalAPagar, coeficiente])

  const selectedPlanObj = useMemo(() => {
    return planosAmortizacao.find(p => p.term === selectedPlanTerm) || planosAmortizacao[0]
  }, [planosAmortizacao, selectedPlanTerm])

  const activeResult = useMemo(() => {
    if (resumoAmortizacao) {
      const prz = resumoAmortizacao.remanescentes
      const totPagar = prz * parcela
      const totJuros = Math.max(0, totPagar - resumoAmortizacao.saldoParaPort)
      return {
        labelParcela: "Parcela",
        parcela: parcela,
        taxa: taxaImplicita,
        prazo: prz,
        totalAPagar: totPagar,
        totalJuros: totJuros
      }
    }

    if (selectedPlanTerm && selectedPlanObj && !selectedPlanObj.invalido && valorBolso <= 0) {
      const prz = selectedPlanObj.term
      const tx = selectedPlanObj.taxa
      const tx2Dec = Math.round(tx * 10000) / 10000
      let pmt = selectedPlanObj.term === prazo ? parcela : selectedPlanObj.parcelaMedia

      if (prz !== prazo) {
        const roundCoef = Math.round(coeficiente * 100000) / 100000
        const isSpecialCoef = roundCoef >= 0.039 && roundCoef <= 0.0455
        if (isSpecialCoef) {
          pmt = selectedPlanObj.parcelaMedia
        } else {
          const pv = valorLiberado
          if (tx2Dec > 0 && prz > 0) {
            const compound = Math.pow(1 + tx2Dec, prz)
            pmt = pv * ((tx2Dec * compound) / (compound - 1))
          } else if (prz > 0) {
            pmt = pv / prz
          }
        }
      }

      const totPagar = selectedPlanObj.totalPagar
      const totJuros = Math.max(0, totPagar - valorLiberado)
      return {
        labelParcela: prz === prazo ? "Parcela" : "Parcela média",
        parcela: pmt,
        taxa: tx2Dec,
        prazo: prz,
        totalAPagar: totPagar,
        totalJuros: totJuros
      }
    }

    return {
      labelParcela: "Parcela",
      parcela: parcela,
      taxa: taxaImplicita,
      prazo: prazo,
      totalAPagar: totalAPagar,
      totalJuros: totalJuros
    }
  }, [selectedPlanTerm, selectedPlanObj, valorBolso, parcela, taxaImplicita, prazo, totalAPagar, totalJuros, valorLiberado, resumoAmortizacao])

  const activeTabelaPrice = useMemo(() => {
    const pmt = activeResult.parcela
    const tx = activeResult.taxa
    const prz = activeResult.prazo

    if (contratoComIof <= 0 || tx <= 0 || prz <= 0) return []
    
    const rows = []
    let saldo = contratoComIof

    for (let m = 1; m <= prz; m++) {
      const juros = saldo * tx
      const principal = Math.min(saldo, pmt - juros)
      const novoSaldo = Math.max(0, saldo - principal)

      rows.push({
        pmtNum: m,
        parcela: pmt,
        principal: principal,
        juros: juros,
        saldoDevedor: novoSaldo,
        saldoInicial: saldo
      })

      saldo = novoSaldo
    }

    return rows
  }, [contratoComIof, activeResult])

  // Portabilidade da Liberação - Handshake & Calculations
  const saldoPort = resumoAmortizacao ? resumoAmortizacao.saldoParaPort : contratoComIof
  const nAtual = resumoAmortizacao ? resumoAmortizacao.remanescentes : activeResult.prazo
  const pmtAtual = resumoAmortizacao ? parcela : activeResult.parcela
  const iAtual = resumoAmortizacao ? taxaImplicita : activeResult.taxa

  useEffect(() => {
    if (nAtual > 0) {
      setNovoPrazoInput(nAtual.toString())
    }
  }, [nAtual])


  const coefPosPort = useMemo(() => {
    if (novoPrazo <= 0) return 0
    if (novaTaxaDecimal <= 0) return 1 / novoPrazo
    const compound = Math.pow(1 + novaTaxaDecimal, novoPrazo)
    if (compound <= 1) return 0
    return (novaTaxaDecimal * compound) / (compound - 1)
  }, [novaTaxaDecimal, novoPrazo])

  const pmtNova = useMemo(() => {
    return saldoPort * coefPosPort
  }, [saldoPort, coefPosPort])

  const totalAtualPort = useMemo(() => pmtAtual * nAtual, [pmtAtual, nAtual])
  const totalNovoPort = useMemo(() => pmtNova * novoPrazo, [pmtNova, novoPrazo])
  const economiaMensal = useMemo(() => pmtAtual - pmtNova, [pmtAtual, pmtNova])
  const economiaTotal = useMemo(() => totalAtualPort - totalNovoPort, [totalAtualPort, totalNovoPort])

  // Price Table - Pós-Portabilidade
  const tabelaPricePosPort = useMemo(() => {
    if (saldoPort <= 0 || novoPrazo <= 0) return []
    const rows = []
    let saldo = saldoPort
    for (let m = 1; m <= novoPrazo; m++) {
      const juros = saldo * novaTaxaDecimal
      const principal = Math.min(saldo, pmtNova - juros)
      const novoSaldo = Math.max(0, saldo - principal)
      rows.push({
        pmtNum: m,
        parcela: pmtNova,
        principal: principal,
        juros: juros,
        saldoDevedor: novoSaldo,
        saldoInicial: saldo
      })
      saldo = novoSaldo
    }
    return rows
  }, [saldoPort, novoPrazo, novaTaxaDecimal, pmtNova])

  const planosAmortizacaoPort = useMemo(() => {
    const terms = [12, 24, 36, 48, 60, 72, 84, 96, 120]
    const pz = novoPrazo > 0 ? novoPrazo : nAtual

    if (pz <= 0 || saldoPort <= 0) return []

    return terms
      .filter(t => t <= pz)
      .map(t => {
        if (t === pz) {
          return {
            term: t,
            taxa: novaTaxaDecimal,
            parcelaMedia: pmtNova,
            totalPagar: pmtNova * t
          }
        }

        const pvFirstT = novaTaxaDecimal > 0
          ? (pmtNova * (1 - Math.pow(1 + novaTaxaDecimal, -t)) / novaTaxaDecimal)
          : (pmtNova * t)

        const pvRemaining = Math.max(0, saldoPort - pvFirstT)
        const sumTotalMes = (t * pmtNova) + pvRemaining
        const pmtMedia = t > 0 ? sumTotalMes / t : 0
        const rateN = calculateImplicitRate(saldoPort, pmtMedia, t)

        return {
          term: t,
          taxa: Math.max(0, rateN),
          parcelaMedia: pmtMedia,
          totalPagar: sumTotalMes
        }
      })
  }, [saldoPort, novoPrazo, nAtual, novaTaxaDecimal, pmtNova])

  const valorLiberadoPort = useMemo(() => {
    if (iofPercent > 0) {
      return saldoPort / (1 + iofPercent / 100)
    }
    return saldoPort
  }, [saldoPort, iofPercent])

  const valorParaAntecipacaoPort = Math.max(0, valorLiberadoPort - valorClientePort)

  const resumoAmortizacaoPort = useMemo(() => {
    if (!amortizacaoPosPort || valorClientePort <= 0 || tabelaPricePosPort.length === 0) {
      return null
    }

    let parcelasQuitadas = 0
    let quantoAntecipado = 0
    let remanescentes = novoPrazo

    for (let q = 1; q < novoPrazo; q++) {
      const remIndex = novoPrazo - q - 1
      const sdRem = remIndex >= 0 ? tabelaPricePosPort[remIndex].saldoDevedor : saldoPort
      const pvAnt = saldoPort - sdRem

      if (pvAnt <= valorParaAntecipacaoPort + 0.01) {
        parcelasQuitadas = q
        quantoAntecipado = pvAnt
        remanescentes = novoPrazo - q
      } else {
        break
      }
    }

    return {
      valorAntecipacao: valorParaAntecipacaoPort,
      quantoAntecipado,
      parcelasQuitadas,
      remanescentes
    }
  }, [amortizacaoPosPort, valorClientePort, tabelaPricePosPort, novoPrazo, saldoPort, valorParaAntecipacaoPort])

  const handleOpenCompareModal = () => {
    setCompareWarning(null)
    setCompareMode("planos")
    const termsAvailable = planosAmortizacao.map((p) => p.term)
    const roundCoef = Math.round(coeficiente * 100000) / 100000
    const isSpecialCoef = roundCoef >= 0.039 && roundCoef <= 0.0455

    if (isSpecialCoef) {
      setSelectedCompareTerms(termsAvailable)
      setShowCompareModal(true)
      return
    }

    const validSelected = selectedCompareTerms.filter((t) => termsAvailable.includes(t))

    if (validSelected.length >= 2) {
      setSelectedCompareTerms(validSelected)
    } else {
      if (selectedPlanTerm && termsAvailable.includes(selectedPlanTerm)) {
        const idx = termsAvailable.indexOf(selectedPlanTerm)
        const autoSet: number[] = [selectedPlanTerm]
        if (idx > 0) autoSet.push(termsAvailable[idx - 1])
        if (idx + 1 < termsAvailable.length && autoSet.length < 3) autoSet.push(termsAvailable[idx + 1])
        if (autoSet.length < 2 && idx + 2 < termsAvailable.length) autoSet.push(termsAvailable[idx + 2])
        setSelectedCompareTerms(autoSet.sort((a, b) => a - b))
      } else {
        setSelectedCompareTerms(termsAvailable.slice(0, Math.min(3, termsAvailable.length)))
      }
    }
    setShowCompareModal(true)
  }

  const handleToggleCompareTerm = (term: number) => {
    setCompareWarning(null)
    if (compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor") {
      setCompareMode("planos")
    }
    if (selectedCompareTerms.includes(term)) {
      if (selectedCompareTerms.length <= 2) {
        setCompareWarning("Selecione pelo menos 2 planos para comparação.")
        return
      }
      setSelectedCompareTerms((prev) => prev.filter((t) => t !== term))
    } else {
      if (selectedCompareTerms.length >= 3) {
        setCompareWarning("Você pode selecionar no máximo 3 planos simultaneamente.")
        return
      }
      setSelectedCompareTerms((prev) => [...prev, term].sort((a, b) => a - b))
    }
  }

  const handleGerarComparativoB = async () => {
    if (!comparativoBRef.current || isGeneratingComparativoB) return
    setIsGeneratingComparativoB(true)
    try {
      await new Promise((resolve) => setTimeout(resolve, 120))
      const dataUrl = await toPng(comparativoBRef.current, {
        quality: 1.0,
        pixelRatio: 2,
        cacheBust: true,
        width: 780,
        height: comparativoBRef.current.offsetHeight,
        style: {
          transform: "none",
          margin: "0"
        }
      })
      const baseName = (clienteNome.trim() || passedClient?.nome || "simulacao")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase()
      const link = document.createElement("a")
      const filePrefix = compareMode === "comparativo_b_supervisor" ? "comparativo_b_supervisor" : "comparativo_b"
      link.download = `${filePrefix}_${baseName || "proposta"}.png`
      link.href = dataUrl
      link.click()
    } catch (err) {
      console.error("Erro ao gerar imagem Comparativo B:", err)
    } finally {
      setIsGeneratingComparativoB(false)
    }
  }

  const handleGerarPDFComparativo = () => {
    const selectedPlans = selectedCompareTerms
      .map((term) => planosAmortizacao.find((p) => p.term === term))
      .filter(Boolean) as Array<(typeof planosAmortizacao)[0]>

    if (selectedPlans.length < 2) return

    const rawClientName = clienteNome.trim() || passedClient?.nome || "Cliente"
    const { titularNome, titularCpf, titularMatricula, titularOrgao } = getComparativoTitularInfo({
      clienteNome: rawClientName,
      passedClientNome: passedClient?.nome,
      passedClientCpf: passedClient?.cpf,
      passedMatricula,
      passedClientMatricula: (passedClient as any)?.matricula,
      passedOrgao,
      passedClientOrgao: passedClient?.orgao
    })
    const client = titularNome
    const initials =
      rawClientName
        .split(" ")
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase() || "CL"

    const consultant = perfil?.nome || "Consultor"
    const email = perfil?.email || ""
    const phone = (perfil as any)?.telefone || ""

    const cpf = titularCpf !== "---" ? titularCpf : ""
    const matricula = titularMatricula !== "---" ? titularMatricula : ""
    const orgao = titularOrgao !== "---" ? titularOrgao : ""
    const clientMetaParts = [
      cpf ? `CPF: ${cpf}` : "",
      matricula ? `Matrícula: ${matricula}` : "",
      orgao || ""
    ].filter(Boolean)
    const todayStr = new Date().toLocaleDateString("pt-BR")

    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    const colsCount = selectedPlans.length
    const s = COMPARE_CARD_STYLES[compareStyle]

    let cardsHtml = ""
    selectedPlans.forEach((plan, idx) => {
      const economiaTotal = totalAPagar > plan.totalPagar ? totalAPagar - plan.totalPagar : 0
      const cardStyle = getCompareCardTheme(compareStyle, plan.term, idx, selectedPlans)

      cardsHtml += compareStyle === 3
        ? `
        <div style="border: 1.5px solid ${cardStyle.cardBorder}; border-radius: 16px; overflow: hidden; background: ${cardStyle.cardBg}; display: flex; flex-direction: column; justify-content: space-between; min-height: 275px; font-family: 'Inter', sans-serif;">
          <div style="display: flex; flex-direction: row; flex: 1;">
            <div style="width: 90px; flex-shrink: 0; background: ${cardStyle.headerBg}; padding: 40px 10px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;">
              <div style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 30px; font-weight: 700; color: ${cardStyle.headerTitleColor}; line-height: 1; letter-spacing: -0.5px;">${plan.term}</div>
              <div style="font-size: 12px; font-weight: 700; color: ${cardStyle.headerTitleColor}; text-transform: uppercase; letter-spacing: 0.8px; margin-top: 5px;">Meses</div>
              ${Number(plan.term) !== Number(prazo) ? `<div style="font-size: 9.5px; font-weight: 500; color: ${cardStyle.headerSubColor}; line-height: 1.25; margin-top: 8px;">Plano de Amortização</div>` : ""}
            </div>
            <div style="flex: 1; padding: 38px 16px; font-size: 13px; display: flex; flex-direction: column; justify-content: center;">
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 11px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-weight: 500;">Desconto Médio</span>
                <span style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 14px; color: ${cardStyle.valueColor}; font-weight: 600;">${formatBRL(plan.parcelaMedia)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 11px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-weight: 500;">Taxa Real</span>
                <span style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 14px; color: ${cardStyle.valueColor}; font-weight: 600;">${formatPercent(plan.taxa, 2)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 11px 0; ${economiaTotal > 0 ? `border-bottom: 1px solid ${cardStyle.dividerColor};` : ""}">
                <span style="color: ${cardStyle.labelColor}; font-weight: 500;">Total Previsto</span>
                <span style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 14px; color: ${cardStyle.valueColor}; font-weight: 600;">${formatBRL(plan.totalPagar)}</span>
              </div>
              ${
                economiaTotal > 0
                  ? `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 11px 0 2px 0;">
                  <span style="color: ${cardStyle.economyLabelColor}; font-weight: 500;">Economia Total</span>
                  <span style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 14px; color: ${cardStyle.economyValueColor}; font-weight: 600;">${formatBRL(economiaTotal)}</span>
                </div>
              `
                  : ""
              }
            </div>
          </div>
          <div style="background-color: ${cardStyle.footerBg || cardStyle.economyBg}; border-top: ${cardStyle.footerBorderTop || "none"}; margin-top: -1px; padding: 21px 16px 20px 16px; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 12px; font-weight: 700; color: ${cardStyle.footerLabelColor || cardStyle.economyLabelColor}; text-transform: uppercase; letter-spacing: 0.7px;">Valor Aprovado</span>
            <span style="font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; font-size: 19px; font-weight: 800; color: ${cardStyle.footerValueColor || cardStyle.releasedValueColor};">${formatBRL(valorLiberado)}</span>
          </div>
        </div>
      `
        : compareStyle === 2
        ? `
        <div style="border: 1px solid ${cardStyle.cardBorder}; border-radius: 16px; overflow: hidden; background: ${cardStyle.cardBg}; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06); font-family: 'Figtree', sans-serif;">
          <div>
            <div style="position: relative; overflow: hidden; background: ${cardStyle.headerBg}; padding: 16px 20px; text-align: left; min-height: 80px; display: flex; flex-direction: column; justify-content: center;">
              <div style="position: absolute; right: -24px; bottom: -40px; width: 135px; height: 105px; border-radius: 9999px; background: radial-gradient(circle at 35% 35%, rgba(255, 226, 150, 0.34) 0%, rgba(255, 185, 70, 0.14) 55%, rgba(255, 160, 0, 0) 75%); pointer-events: none;"></div>
              <div style="position: relative; z-index: 1; font-family: 'Figtree', sans-serif; font-size: 28px; font-weight: 900; color: ${cardStyle.headerTitleColor}; letter-spacing: -0.025em; line-height: 1.1; font-variant-numeric: tabular-nums;">${plan.term} Meses</div>
              ${idx < 2 && Number(plan.term) !== Number(prazo) ? `<div style="position: relative; z-index: 1; font-family: 'Figtree', sans-serif; font-size: 11px; font-weight: 600; color: ${cardStyle.headerSubColor}; margin-top: 4px;">Plano de Amortização</div>` : ""}
            </div>
            <div style="padding: 16px 20px 0 20px;">
              <div style="padding-bottom: 14px; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <div style="font-family: 'Figtree', sans-serif; font-size: 12.5px; font-weight: 700; color: ${cardStyle.labelColor}; text-transform: uppercase; letter-spacing: 0.02em;">Valor Liberado</div>
                <div style="font-family: 'Figtree', sans-serif; font-size: 29px; font-weight: 900; color: ${cardStyle.releasedValueColor}; letter-spacing: -0.03em; line-height: 1.1; margin-top: 3px; font-variant-numeric: tabular-nums;">${formatBRL(valorLiberado)}</div>
              </div>
            </div>
            <div style="padding: 10px 20px 14px 20px; font-family: 'Figtree', sans-serif;">
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-size: 14px; font-weight: 500;">Parcela Média</span>
                <span style="color: ${cardStyle.valueColor}; font-size: 14.5px; font-weight: 800; font-variant-numeric: tabular-nums;">${formatBRL(plan.parcelaMedia)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-size: 14px; font-weight: 500;">Taxa Mês</span>
                <span style="color: ${cardStyle.valueColor}; font-size: 14.5px; font-weight: 800; font-variant-numeric: tabular-nums;">${formatPercent(plan.taxa, 2)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0;">
                <span style="color: ${cardStyle.labelColor}; font-size: 14px; font-weight: 500;">Total Previsto</span>
                <span style="color: ${cardStyle.valueColor}; font-size: 14.5px; font-weight: 800; font-variant-numeric: tabular-nums;">${formatBRL(plan.totalPagar)}</span>
              </div>
            </div>
          </div>

          ${
            economiaTotal > 0
              ? `
            <div style="padding: 0 20px 18px 20px;">
              <div style="background-color: ${cardStyle.economyBg}; border-radius: 12px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                <span style="font-family: 'Figtree', sans-serif; font-size: 11px; font-weight: 800; color: ${cardStyle.economyLabelColor}; text-transform: uppercase; letter-spacing: 0.01em;">Economia no Total</span>
                <span style="border-left: 1px solid #F4D1AC; padding-left: 10px; font-family: 'Figtree', sans-serif; font-size: 18px; font-weight: 900; letter-spacing: -0.02em; color: ${cardStyle.economyValueColor}; font-variant-numeric: tabular-nums;">${formatBRL(economiaTotal)}</span>
              </div>
            </div>
          `
              : ""
          }
        </div>
      `
        : `
        <div style="border: 2px solid ${cardStyle.cardBorder}; ${cardStyle.cardTopAccent ? `border-top: ${cardStyle.cardTopAccent};` : ""} border-radius: 16px; overflow: hidden; background: ${cardStyle.cardBg}; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="background: ${cardStyle.headerBg}; border-bottom: ${cardStyle.headerBorderBottom}; padding: 16px; text-align: center; min-height: 72px; display: flex; flex-direction: column; justify-content: center; align-items: center;">
              <div style="font-size: 24px; font-weight: 900; color: ${cardStyle.headerTitleColor}; letter-spacing: -0.5px;">${plan.term} Meses</div>
              ${Number(plan.term) !== Number(prazo) ? `<div style="font-size: 10px; font-weight: 600; color: ${cardStyle.headerSubColor}; letter-spacing: 0.5px; margin-top: 2px;">Plano de Amortização</div>` : ""}
            </div>
            <div style="padding: 16px; font-size: 12px;">
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-weight: 600;">Valor Liberado</span>
                <span style="color: ${cardStyle.releasedValueColor}; font-weight: 800; font-size: 16px;">${formatBRL(valorLiberado)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-weight: 600;">Parcela Média</span>
                <span style="color: ${cardStyle.valueColor}; font-weight: 800;">${formatBRL(plan.parcelaMedia)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid ${cardStyle.dividerColor};">
                <span style="color: ${cardStyle.labelColor}; font-weight: 600;">Taxa Mês</span>
                <span style="color: ${cardStyle.valueColor}; font-weight: 800;">${formatPercent(plan.taxa, 2)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0;">
                <span style="color: ${cardStyle.labelColor}; font-weight: 600;">Total Previsto</span>
                <span style="color: ${cardStyle.valueColor}; font-weight: 800;">${formatBRL(plan.totalPagar)}</span>
              </div>
            </div>
          </div>

          ${
            economiaTotal > 0
              ? `
            <div style="padding: 16px; padding-top: 0;">
              <div style="background-color: ${cardStyle.economyBg}; border: 1px solid ${cardStyle.economyBorder}; border-radius: 12px; padding: 12px; text-align: center;">
                <div style="font-size: 10px; font-weight: 800; color: ${cardStyle.economyLabelColor}; text-transform: uppercase; letter-spacing: 0.5px;">Economia no Total</div>
                <div style="font-size: 16px; font-weight: 900; color: ${cardStyle.economyValueColor}; margin-top: 2px;">${formatBRL(economiaTotal)}</div>
              </div>
            </div>
          `
              : ""
          }
        </div>
      `
    })

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Comparativo de Planos de Amortização - ${client}</title>
          ${compareStyle === 3 || compareStyle === 2 ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800;900&family=Inter:wght@500;600;700;800&display=swap" />` : ""}
          <style>
            @page { size: A4 landscape; margin: 0mm; }
            * { ${compareStyle === 3 || compareStyle === 2 ? "" : "font-family: Arial, Helvetica, sans-serif !important; "}box-sizing: border-box; }
            body { 
              font-family: ${compareStyle === 3 ? "'Inter', Arial, Helvetica, sans-serif" : compareStyle === 2 ? "'Figtree', Arial, Helvetica, sans-serif" : "Arial, Helvetica, sans-serif"}; 
              margin: 0; 
              padding: 10mm 12mm; 
              color: #1E293B; 
              background: #FFFFFF; 
              -webkit-print-color-adjust: exact !important; 
              print-color-adjust: exact !important; 
            }
            @media print { 
              @page { size: A4 landscape; margin: 0mm; }
              .no-print { display: none !important; }
            }
            .title-banner {
              text-align: center;
              margin-bottom: 12px;
            }
            .main-title {
              font-size: 22px;
              font-weight: 900;
              color: #0F172A;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .green-line {
              height: 4px;
              background-color: ${s.pdfAccentColor};
              border-radius: 2px;
              margin: 8px 0 16px 0;
            }
            .meta-grid {
              display: flex;
              justify-content: space-between;
              align-items: center;
              background-color: #F8FAFC;
              border: 1px solid #E2E8F0;
              border-radius: 10px;
              padding: 12px 18px;
              margin-bottom: 20px;
              font-size: 12px;
            }
            .client-box {
              display: flex;
              align-items: center;
              gap: 10px;
            }
            .avatar {
              width: 36px;
              height: 36px;
              border-radius: 50%;
              background: ${s.pdfAvatarBg};
              color: ${s.pdfAvatarColor};
              border: ${s.pdfAvatarBorder};
              font-weight: 900;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 13px;
            }
            .consultant-box {
              text-align: right;
            }
            .cards-grid {
              display: grid;
              grid-template-columns: repeat(${colsCount}, 1fr);
              gap: 16px;
              margin-bottom: 20px;
            }
            .footer-info {
              border-top: 1px solid #E2E8F0;
              padding-top: 10px;
              font-size: 10px;
              color: #64748B;
              display: flex;
              justify-content: space-between;
            }
          </style>
        </head>
        <body>
          <button onclick="window.print()" class="no-print" style="position: fixed; top: 18px; right: 24px; background-color: ${s.pdfAccentColor}; color: ${compareStyle === 1 ? "#0F172A" : "#FFFFFF"}; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 10px; border: none; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); font-family: inherit; z-index: 100;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
            <span>Imprimir / Salvar PDF (Paisagem)</span>
          </button>

          <div class="title-banner">
            <div class="main-title">Comparativo de Planos de Amortização</div>
          </div>
          <div class="green-line"></div>

          <div class="meta-grid">
            <div class="client-box">
              <div class="avatar">${initials}</div>
              <div>
                <div style="font-weight: 900; font-size: 14px; color: #0F172A;">${client}</div>
                ${clientMetaParts.length > 0 ? `<div style="color: #64748B; font-size: 11px;">${clientMetaParts.join(" • ")}</div>` : ""}
              </div>
            </div>
            <div class="consultant-box">
              <div style="font-weight: 800; color: ${s.pdfAccentColor}; font-size: 13px;">${consultant}</div>
              ${email ? `<div style="color: #64748B; font-size: 11px;">${email}</div>` : ""}
              ${phone ? `<div style="color: #64748B; font-size: 11px;">${phone}</div>` : ""}
            </div>
          </div>

          <div class="cards-grid">
            ${cardsHtml}
          </div>

          <div class="footer-info">
            <span>SharkConsig - Calculadora e Simulação Comercial</span>
            <span>Data da Simulação: ${todayStr}</span>
          </div>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  const handleGerarPDF = async () => {
    const vContrato = (activeTab === "port_liberacao" || activeTab === "amort_pos_port")
      ? (saldoPort || 0)
      : (contratoComIof || valorLiberado || 0);

    const przEst = (activeTab === "port_liberacao" || activeTab === "amort_pos_port")
      ? (novoPrazo || 0)
      : (activeResult?.prazo || 0);

    const pmMedia = (activeTab === "port_liberacao" || activeTab === "amort_pos_port")
      ? (pmtNova || 0)
      : (activeResult?.parcela || 0);

    const txAm = (activeTab === "port_liberacao" || activeTab === "amort_pos_port")
      ? (novaTaxaDecimal ? novaTaxaDecimal * 100 : 0)
      : (activeResult?.taxa ? activeResult.taxa * 100 : 0);

    const client = clienteNome.trim() || passedClient?.nome || "Cliente"
    const initials = client
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "CL"

    const consultant = perfil?.nome || "Elisandra Cassol"
    const email = perfil?.email || "elis_cassol@yahoo.com.br"
    const phone = (perfil as any)?.telefone || ""
    const consultantPhoto = (perfil as any)?.foto_proposta_url || (perfil as any)?.foto_url || ""

    const formatFullCPF = (c?: string) => {
      if (!c) return ""
      const d = String(c).replace(/\D/g, "")
      if (d.length === 11) {
        return `${d.substring(0, 3)}.${d.substring(3, 6)}.${d.substring(6, 9)}-${d.substring(9, 11)}`
      }
      return String(c)
    }

    const cpf = formatFullCPF(passedClient?.cpf)
    const orgao = passedOrgao || (passedClient?.orgao as string) || ""
    const defaultValidityDays = 1
    const validityDate = new Date()
    validityDate.setDate(validityDate.getDate() + defaultValidityDays)
    const validityDateStr = `${String(validityDate.getDate()).padStart(2, "0")}/${String(validityDate.getMonth() + 1).padStart(2, "0")}/${validityDate.getFullYear()}`
    const todayStr = new Date().toLocaleDateString("pt-BR")

    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    if (activeTab === "port_liberacao" || activeTab === "amort_pos_port") {
      let rowsHtmlPort = ""
      tabelaPricePosPort.forEach((row) => {
        const isEven = row.pmtNum % 2 === 0
        const rowBg = isEven ? "#F8FAFC" : "#FFFFFF"
        rowsHtmlPort += `
          <tr style="background-color: ${rowBg}; border-bottom: 1px solid #E2E8F0;">
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B;">${row.pmtNum}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B;">${formatBRL(row.parcela)}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #475569;">${formatBRL(row.principal)}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #475569;">${formatBRL(row.juros)}</td>
            <td style="padding: 10px 16px; text-align: right; font-weight: bold; color: #1E293B;">${formatBRL(row.saldoDevedor)}</td>
          </tr>
        `
      })

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title></title>
            <style>
              @page { size: A4; margin: 0mm; }
              * { font-family: Arial, Helvetica, sans-serif !important; }
              body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 10mm 12mm; color: #1E293B; background: #FFF; position: relative; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
              @media print { 
                @page { size: A4; margin: 0mm; }
                .no-print { display: none !important; }
                * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
                body { padding: 10mm 12mm; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
              }
              .pdf-header { padding: 16px 0 0 0; }
              .pdf-title { margin: 0 0 12px 0; font-size: 26px; letter-spacing: 1px; font-weight: 900; text-transform: uppercase; color: #64748B; text-align: center; }
              .green-bar { height: 4px; background-color: #00D492; border-radius: 2px; margin-bottom: 20px; }
              .sub-header { display: flex; justify-content: space-between; align-items: center; padding: 0 4px; }
              .client-info { display: flex; align-items: center; gap: 12px; }
              .avatar { width: 38px; height: 38px; border-radius: 50%; background: #00D492; color: #111827; font-weight: 900; display: flex; align-items: center; justify-content: center; font-size: 14px; }
              .consultant-info { text-align: right; font-size: 12px; }
              .consultant-info .name { color: #00D492; font-weight: bold; font-size: 13px; }
              .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; align-items: stretch; }
              .metric-card { border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 12px; background: #FFF; display: flex; flex-direction: column; justify-content: space-between; height: 100%; box-sizing: border-box; }
              .metric-label { font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; }
              .metric-value { font-size: 16px; font-weight: 900; color: #0F172A; margin: 6px 0 4px 0; line-height: 1.2; }
              .metric-highlight { color: #00D492; }
              .metric-sub { font-size: 10.5px; color: #64748B; font-weight: 600; }
              .table-container { margin: 0 0 24px 0; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden; }
              table { width: 100%; border-collapse: collapse; font-size: 12px; }
              th { background-color: #111827; color: #00D492; padding: 12px 16px; text-transform: uppercase; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-align: center; }
              .footer-note { margin: 24px 0; font-size: 10px; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 12px; display: flex; justify-content: space-between; }
            </style>
          </head>
          <body>
            <!-- Top Right Gerar PDF Button -->
            <button id="btn-gerar-pdf-page" onclick="openCustomizeModal()" class="no-print" style="position: absolute; top: 20px; right: 28px; background-color: #00D492; color: #162546; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 10px; border: none; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); font-family: inherit; transition: all 0.2s; z-index: 100;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>Gerar PDF</span>
            </button>

            <!-- Modal Overlay for PDF Personalization -->
            <div id="customize-pdf-modal" class="modal-overlay no-print" style="display: none; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px); z-index: 9999; align-items: center; justify-content: center; padding: 16px;">
              <div style="background: #FFFFFF; border-radius: 16px; width: 100%; max-width: 520px; padding: 24px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); border: 1px solid #E2E8F0; font-family: inherit; color: #0F172A; max-height: 90vh; overflow-y: auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #E2E8F0; padding-bottom: 14px; margin-bottom: 18px;">
                  <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(0, 212, 146, 0.15); display: flex; align-items: center; justify-content: center; color: #00D492;">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#162546" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
                    </div>
                    <div>
                      <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #162546;">Personalizar PDF</h3>
                      <p style="margin: 2px 0 0 0; font-size: 11px; color: #64748B;">Plano de Amortização</p>
                    </div>
                  </div>
                  <button onclick="closeCustomizeModal()" style="background: none; border: none; font-size: 20px; color: #94A3B8; cursor: pointer; padding: 4px; border-radius: 6px; font-weight: 700;">✕</button>
                </div>

                <div style="display: flex; flex-direction: column; gap: 14px; margin-bottom: 20px;">
                  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div>
                      <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">NOME DO CLIENTE</label>
                      <input id="input-modal-client" type="text" value="${client}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                    </div>
                    <div>
                      <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">CPF DO CLIENTE</label>
                      <input id="input-modal-cpf" type="text" value="${cpf}" placeholder="000.000.000-00" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                    </div>
                  </div>

                  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div>
                      <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">ÓRGÃO / CONVÊNIO</label>
                      <input id="input-modal-orgao" type="text" value="${orgao}" placeholder="Ex: GOVERNO SP, INSS..." style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                    </div>
                    <div>
                      <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">VALIDADE DA PROPOSTA (DIAS)</label>
                      <input id="input-modal-validity" type="number" min="1" max="90" value="${defaultValidityDays}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                    </div>
                  </div>

                  <div style="border-top: 1px solid #F1F5F9; padding-top: 10px;">
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">DADOS DO CONSULTOR</label>
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                      <div>
                        <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">NOME</label>
                        <input id="input-modal-consultant" type="text" value="${consultant}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                      </div>
                      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                        <div>
                          <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">E-MAIL</label>
                          <input id="input-modal-email" type="text" value="${email}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                        </div>
                        <div>
                          <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">TELEFONE</label>
                          <input id="input-modal-phone" type="text" value="${phone}" placeholder="(00) 00000-0000" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style="border-top: 1px solid #F1F5F9; padding-top: 10px;">
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">FOTO DO CONSULTOR (PNG SEM FUNDO)</label>
                    <div style="display: flex; gap: 12px; align-items: center;">
                      <div id="consultant-photo-preview-box" style="width: 48px; height: 48px; border-radius: 10px; border: 1px dashed #CBD5E1; background: #F8FAFC; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0;">
                        <img id="consultant-photo-img-preview" src="${consultantPhoto}" style="width: 100%; height: 100%; object-fit: contain; display: ${consultantPhoto ? 'block' : 'none'};" />
                        <span id="consultant-photo-placeholder-icon" style="display: ${consultantPhoto ? 'none' : 'block'}; font-size: 18px; color: #94A3B8;">📷</span>
                      </div>
                      <div style="flex: 1; display: flex; flex-direction: column; gap: 4px;">
                        <input id="input-modal-photo-file" type="file" accept="image/*" style="display: none;" onchange="handlePhotoUpload(event)" />
                        <button onclick="document.getElementById('input-modal-photo-file').click()" style="background: #F1F5F9; color: #334155; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px 10px; font-size: 11px; font-weight: 700; cursor: pointer; text-align: center; width: fit-content;">Selecionar Foto</button>
                        <div style="display: flex; gap: 12px; align-items: center; margin-top: 2px;">
                          <button id="btn-remove-photo" onclick="removePhoto()" style="background: none; border: none; color: #EF4444; font-size: 10px; font-weight: 700; cursor: pointer; padding: 0; display: ${consultantPhoto ? 'inline-block' : 'none'};">Remover foto</button>
                          <label style="display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: #475569; cursor: pointer;">
                            <input id="check-show-photo" type="checkbox" ${consultantPhoto ? 'checked' : ''} style="width: 14px; height: 14px; accent-color: #00D492; cursor: pointer;" />
                            Mostrar no PDF
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style="border-top: 1px solid #F1F5F9; padding-top: 10px; display: flex; flex-direction: column; gap: 8px;">
                    <label style="font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">OPÇÕES DE EXIBIÇÃO</label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-card-contrato" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir VALOR DO CONTRATO
                    </label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-card-prazo" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir DURAÇÃO
                    </label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-card-parcela" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir PARCELA MÉDIA
                    </label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-card-taxa" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir TAXA A.M.
                    </label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-consultant" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir Informações do Consultor
                    </label>

                    <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                      <input id="check-show-footer" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                      Exibir Rodapé Legal
                    </label>
                  </div>
                </div>

                <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid #E2E8F0; padding-top: 14px;">
                  <button onclick="closeCustomizeModal()" style="background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 700; cursor: pointer;">Cancelar</button>
                  <button onclick="applyPDFCustomization()" style="background: #00D492; color: #162546; border: none; border-radius: 8px; padding: 8px 18px; font-size: 12px; font-weight: 800; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.08);">Aplicar Personalização</button>
                </div>
              </div>
            </div>
            <div class="pdf-header">
              <!-- Top Branding Header -->
              <div id="branding-logo-header" style="display: flex; align-items: center; justify-content: center; gap: 16px; padding-bottom: 16px; border-bottom: 1px solid #E2E8F0; margin-bottom: 40px;">
                <div style="display: flex; align-items: center; justify-content: center;">
                  <img src="/logo.png" alt="SharkConsig" style="height: 38px; object-fit: contain;" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                  <div style="display: none; align-items: center; gap: 6px; font-weight: 900; font-size: 22px; color: #162546;">
                    <span style="color: #00D492;">Shark</span>Consig
                  </div>
                </div>
                <span style="color: #CBD5E1; font-size: 28px; font-weight: 300; margin: 0 4px;">|</span>
                <div style="display: flex; flex-direction: column; text-align: left;">
                  <span style="font-size: 10px; color: #64748B; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; line-height: 1;">FORMALIZAÇÃO DE</span>
                  <span style="font-size: 24px; font-weight: 900; color: #162546; letter-spacing: -0.5px; line-height: 1.1; text-transform: uppercase;">PROPOSTA</span>
                </div>
              </div>

              <!-- Main Dark Blue Banner Card -->
              <div id="header-banner-card" style="background-color: #162546 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; border-radius: 18px; padding: 20px 24px; color: #FFF; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); position: relative; overflow: visible;">
                <!-- Left: Client Details -->
                <div style="display: flex; align-items: center; gap: 16px;">
                  <div style="width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid #F4C600; display: flex; align-items: center; justify-content: center; background: rgba(244, 198, 0, 0.1); color: #F4C600; font-weight: 900; font-size: 15px; flex-shrink: 0;">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path>
                      <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                  </div>
                  <div style="display: flex; flex-direction: column; text-align: left;">
                    <div class="client-name-display" style="font-weight: 900; font-size: 14px; text-transform: uppercase; color: #FFFFFF; letter-spacing: 0.5px; line-height: 1.2;">${client}</div>
                    <div class="client-meta-display" style="font-size: 11px; color: #94A3B8; margin-top: 3px; font-weight: 600; display: flex; flex-direction: column; gap: 2px;">
                      <span class="cpf-display">${cpf ? 'CPF: ' + formatMaskedCPF(cpf) : ''}</span>
                      <span class="orgao-display">${orgao ? 'Órgão: ' + orgao : ''}</span>
                    </div>
                  </div>
                </div>

                <!-- Center: Consultant Photo Banner -->
                <div id="consultant-photo-banner" style="display: ${consultantPhoto ? 'flex' : 'none'}; align-items: flex-end; justify-content: center; position: absolute; left: 50%; transform: translateX(-50%); bottom: 0; height: 140px; pointer-events: none; z-index: 10;">
                  <img id="banner-consultant-photo-img" src="${consultantPhoto}" style="max-height: 140px; height: 140px; width: auto; object-fit: contain; object-position: bottom;" />
                </div>

                <!-- Right: Consultant Details -->
                <div id="consultant-info-banner" style="display: flex; flex-direction: column; text-align: right; align-items: flex-end; gap: 4px; border-left: 1px solid rgba(255, 255, 255, 0.15); padding-left: 20px;">
                  <div class="consultant-name-display" style="color: #F4C600; font-weight: 900; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">${consultant}</div>
                  <div style="display: flex; align-items: center; gap: 6px; color: #E2E8F0; font-size: 11px; font-weight: 500;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect width="20" height="16" x="2" y="4" rx="2"></rect>
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>
                    </svg>
                    <span class="email-display">${email}</span>
                  </div>
                  <div class="phone-wrapper" style="display: ${phone ? 'flex' : 'none'}; align-items: center; gap: 6px; color: #E2E8F0; font-size: 11px; font-weight: 500;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span class="phone-display">${phone}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="metrics-grid">
              <div class="metric-card" id="metric-card-contrato">
                <div class="metric-label">SALDO PORTADO</div>
                <div class="metric-value">${formatBRL(saldoPort)}</div>
                <div class="metric-sub">Prazo anterior: ${nAtual} meses</div>
              </div>
              <div class="metric-card" id="metric-card-parcela">
                <div class="metric-label">NOVA PARCELA</div>
                <div class="metric-value metric-highlight">${formatBRL(pmtNova)}</div>
                <div class="metric-sub">Economia mensal: ${formatBRL(economiaMensal)}</div>
              </div>
              <div class="metric-card" id="metric-card-prazo">
                <div class="metric-label">NOVO PRAZO</div>
                <div class="metric-value">${novoPrazo} meses</div>
                <div class="metric-sub">Economia total: ${formatBRL(economiaTotal)}</div>
              </div>
            </div>

            <div class="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Nº PMT</th>
                    <th>PARCELA</th>
                    <th>PRINCIPAL</th>
                    <th>JUROS</th>
                    <th style="text-align: right;">SALDO DEVEDOR</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtmlPort}
                </tbody>
              </table>
            </div>

            <div class="footer-note" style="margin: 24px 32px; font-size: 10px; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 12px; display: flex; flex-direction: column; gap: 6px;">
              <div style="display: flex; flex-direction: column; gap: 3px; font-size: 10px; color: #475569; line-height: 1.4;">
                <div>• Cálculos de amortização de parcela são diários e sofrem alteração.</div>
                <div>• Proposta válida até <span class="validity-date-display">${validityDateStr}</span>, sujeita a alteração sem aviso prévio.</div>
                <div>• A taxa de juros final e a redução do valor da parcela poderão sofrer oscilações a critério das instituições bancárias.</div>
              </div>
            </div>

            <script>
              var currentPhotoData = "${consultantPhoto}";

              function handlePhotoUpload(e) {
                var file = e.target.files[0];
                if (file) {
                  var reader = new FileReader();
                  reader.onload = function(evt) {
                    currentPhotoData = evt.target.result;
                    var imgPrev = document.getElementById('consultant-photo-img-preview');
                    var placeholder = document.getElementById('consultant-photo-placeholder-icon');
                    var removeBtn = document.getElementById('btn-remove-photo');
                    var checkShow = document.getElementById('check-show-photo');
                    if (imgPrev) { imgPrev.src = currentPhotoData; imgPrev.style.display = 'block'; }
                    if (placeholder) placeholder.style.display = 'none';
                    if (removeBtn) removeBtn.style.display = 'inline-block';
                    if (checkShow) checkShow.checked = true;
                  };
                  reader.readAsDataURL(file);
                }
              }

              function removePhoto() {
                currentPhotoData = "";
                var imgPrev = document.getElementById('consultant-photo-img-preview');
                var placeholder = document.getElementById('consultant-photo-placeholder-icon');
                var removeBtn = document.getElementById('btn-remove-photo');
                var checkShow = document.getElementById('check-show-photo');
                var fileInput = document.getElementById('input-modal-photo-file');
                if (imgPrev) { imgPrev.src = ""; imgPrev.style.display = 'none'; }
                if (placeholder) placeholder.style.display = 'block';
                if (removeBtn) removeBtn.style.display = 'none';
                if (checkShow) checkShow.checked = false;
                if (fileInput) fileInput.value = "";
              }

              function openCustomizeModal() {
                document.getElementById('customize-pdf-modal').style.display = 'flex';
              }
              function closeCustomizeModal() {
                document.getElementById('customize-pdf-modal').style.display = 'none';
              }
              function maskCPF(cpf) {
                if (!cpf) return '';
                var digits = cpf.replace(/\D/g, '');
                if (digits.length >= 11) {
                  var d = digits.substring(0, 11);
                  return d.substring(0, 3) + '.***.***-' + d.substring(9, 11);
                }
                if (digits.length >= 3) {
                  var end = digits.length > 3 ? digits.substring(digits.length - 2) : '**';
                  return digits.substring(0, 3) + '.***.***-' + end;
                }
                return cpf.replace(/^(\d{3})\.?\d{3}\.?\d{3}-?(\d{2})$/, '$1.***.***-$2');
              }

              function applyPDFCustomization() {
                var clientVal = document.getElementById('input-modal-client').value.trim();
                var cpfVal = document.getElementById('input-modal-cpf').value.trim();
                var orgaoVal = document.getElementById('input-modal-orgao').value.trim();
                var consultantVal = document.getElementById('input-modal-consultant').value.trim();
                var emailVal = document.getElementById('input-modal-email').value.trim();
                var phoneVal = document.getElementById('input-modal-phone').value.trim();
                var validityDaysVal = parseInt(document.getElementById('input-modal-validity').value) || 1;

                var showCardContrato = document.getElementById('check-show-card-contrato') ? document.getElementById('check-show-card-contrato').checked : true;
                var showCardPrazo = document.getElementById('check-show-card-prazo') ? document.getElementById('check-show-card-prazo').checked : true;
                var showCardParcela = document.getElementById('check-show-card-parcela') ? document.getElementById('check-show-card-parcela').checked : true;
                var showCardTaxa = document.getElementById('check-show-card-taxa') ? document.getElementById('check-show-card-taxa').checked : true;

                var showConsultant = document.getElementById('check-show-consultant').checked;
                var showFooter = document.getElementById('check-show-footer').checked;
                var showPhoto = document.getElementById('check-show-photo') ? document.getElementById('check-show-photo').checked : false;

                var d = new Date();
                d.setDate(d.getDate() + validityDaysVal);
                var day = String(d.getDate()).padStart(2, '0');
                var month = String(d.getMonth() + 1).padStart(2, '0');
                var year = d.getFullYear();
                var formattedValidityDate = day + '/' + month + '/' + year;

                var clientEls = document.querySelectorAll('.client-name-display');
                clientEls.forEach(function(el) { el.textContent = clientVal || 'CLIENTE'; });

                var maskedCpf = maskCPF(cpfVal);
                var cpfEls = document.querySelectorAll('.cpf-display');
                cpfEls.forEach(function(el) { el.textContent = cpfVal ? 'CPF: ' + maskedCpf : ''; });

                var orgaoEls = document.querySelectorAll('.orgao-display');
                orgaoEls.forEach(function(el) { 
                  if (orgaoVal) {
                    el.textContent = 'Órgão: ' + orgaoVal;
                  } else {
                    el.textContent = '';
                  }
                });

                var consultantEls = document.querySelectorAll('.consultant-name-display');
                consultantEls.forEach(function(el) { el.textContent = consultantVal; });

                var emailEls = document.querySelectorAll('.email-display');
                emailEls.forEach(function(el) { el.textContent = emailVal; });

                var phoneEls = document.querySelectorAll('.phone-display');
                phoneEls.forEach(function(el) { el.textContent = phoneVal; });

                var phoneWrappers = document.querySelectorAll('.phone-wrapper');
                phoneWrappers.forEach(function(el) {
                  el.style.display = phoneVal ? 'flex' : 'none';
                });

                var validityEls = document.querySelectorAll('.validity-date-display');
                validityEls.forEach(function(el) { el.textContent = formattedValidityDate; });

                var cardContrato = document.getElementById('metric-card-contrato');
                if (cardContrato) cardContrato.style.display = showCardContrato ? 'flex' : 'none';

                var cardPrazo = document.getElementById('metric-card-prazo');
                if (cardPrazo) cardPrazo.style.display = showCardPrazo ? 'flex' : 'none';

                var cardParcela = document.getElementById('metric-card-parcela');
                if (cardParcela) cardParcela.style.display = showCardParcela ? 'flex' : 'none';

                var cardTaxa = document.getElementById('metric-card-taxa');
                if (cardTaxa) cardTaxa.style.display = showCardTaxa ? 'flex' : 'none';

                var consultantBox = document.getElementById('consultant-info-banner');
                if (consultantBox) consultantBox.style.display = showConsultant ? 'flex' : 'none';

                var photoBox = document.getElementById('consultant-photo-banner');
                var photoImg = document.getElementById('banner-consultant-photo-img');
                if (photoBox) {
                  if (showPhoto && currentPhotoData) {
                    if (photoImg) photoImg.src = currentPhotoData;
                    photoBox.style.display = 'flex';
                  } else {
                    photoBox.style.display = 'none';
                  }
                }

                var footerEl = document.querySelector('.footer-note');
                if (footerEl) footerEl.style.display = showFooter ? 'flex' : 'none';

                var proposalPayload = {
                  cliente_cpf: cpfVal ? cpfVal.replace(/\D/g, '') : '',
                  cliente_nome: clientVal || '',
                  valor_contrato: ${vContrato},
                  prazo_estrategia: ${przEst},
                  parcela_media: ${pmMedia},
                  taxa_am: ${txAm}
                };

                var proposalSaved = false;
                if (window.opener) {
                  try {
                    if (typeof window.opener.saveCalculatorProposal === 'function') {
                      window.opener.saveCalculatorProposal(proposalPayload);
                      proposalSaved = true;
                    }
                  } catch (e) {}
                  if (!proposalSaved) {
                    try {
                      window.opener.postMessage({ type: 'SAVE_CALCULATOR_PROPOSAL', payload: proposalPayload }, '*');
                      proposalSaved = true;
                    } catch (e) {}
                  }
                }
                if (!proposalSaved) {
                  try {
                    if (typeof BroadcastChannel !== 'undefined') {
                      var bc = new BroadcastChannel('calculator_proposals_channel');
                      bc.postMessage({ type: 'SAVE_CALCULATOR_PROPOSAL', payload: proposalPayload });
                    }
                  } catch (e) {}
                }

                closeCustomizeModal();

                setTimeout(function() {
                  window.print();
                }, 150);
              }
            </script>
          </body>
        </html>
      `)
      printWindow.document.close()
      return
    }

    const roundCoef = Math.round(coeficiente * 100000) / 100000
    const isSpecialCoef = roundCoef >= 0.039 && roundCoef <= 0.0455
    const isSpecialTerm = isSpecialCoef && (activeResult.prazo === 12 || activeResult.prazo === 24)
    const rateForAmort = isSpecialTerm ? 0.05 : taxaImplicita
    const graceMonths = isSpecialTerm ? 3 : 0

    const term = activeResult.prazo
    const pmt = activeResult.parcela
    const tx = activeResult.taxa

    let rowsHtml = ""

    if (term < prazo) {
      const dynPlan = calculateDynamicAmortizationPlan(prazo, term, parcela, rateForAmort, graceMonths)
      for (const row of dynPlan) {
        const isEven = row.month % 2 === 0
        const rowBg = isEven ? "#F8FAFC" : "#FFFFFF"
        const amortNumsStr = row.amortNums.length > 0 ? row.amortNums.join(", ") : "-"
        const amortValsStr = row.amortVals.length > 0 
          ? row.amortVals.map(v => formatBRL(v)).join("<br/>") 
          : formatBRL(0)

        rowsHtml += `
          <tr style="background-color: ${rowBg}; border-bottom: 1px solid #E2E8F0;">
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${row.month}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${formatBRL(row.fixedParcela)}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #475569; vertical-align: top;">${amortNumsStr}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${amortValsStr}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${formatBRL(row.totalMes)}</td>
          </tr>
        `
      }
    } else {
      for (let m = 1; m <= term; m++) {
        const isEven = m % 2 === 0
        const rowBg = isEven ? "#F8FAFC" : "#FFFFFF"
        rowsHtml += `
          <tr style="background-color: ${rowBg}; border-bottom: 1px solid #E2E8F0;">
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${m}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${formatBRL(parcela)}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #475569; vertical-align: top;">-</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${formatBRL(0)}</td>
            <td style="padding: 10px 16px; text-align: center; font-weight: bold; color: #1E293B; vertical-align: top;">${formatBRL(parcela)}</td>
          </tr>
        `
      }
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title></title>
          <style>
            @page { size: A4; margin: 0mm; }
            * { font-family: Arial, Helvetica, sans-serif !important; }
            body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 10mm 12mm; color: #1E293B; background: #FFF; position: relative; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
            @media print { 
              @page { size: A4; margin: 0mm; }
              .no-print { display: none !important; }
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
              body { padding: 10mm 12mm; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
            }
            .pdf-header { padding: 16px 0 0 0; }
            .pdf-title { margin: 0 0 12px 0; font-size: 26px; letter-spacing: 1px; font-weight: 900; text-transform: uppercase; color: #64748B; text-align: center; }
            .green-bar { height: 4px; background-color: #00D492; border-radius: 2px; margin-bottom: 20px; }
            .sub-header { display: flex; justify-content: space-between; align-items: center; padding: 0 4px; }
            .client-info { display: flex; align-items: center; gap: 12px; }
            .avatar { width: 38px; height: 38px; border-radius: 50%; background: #00D492; color: #111827; font-weight: 900; display: flex; align-items: center; justify-content: center; font-size: 14px; }
            .consultant-info { text-align: right; font-size: 12px; }
            .consultant-info .name { color: #00D492; font-weight: bold; font-size: 13px; }
            .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; align-items: stretch; }
            .metric-card { border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 12px; background: #FFF; display: flex; flex-direction: column; justify-content: space-between; height: 100%; box-sizing: border-box; }
            .metric-label { font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; }
            .metric-value { font-size: 16px; font-weight: 900; color: #0F172A; margin: 6px 0 4px 0; line-height: 1.2; }
            .metric-highlight { color: #00D492; }
            .metric-sub { font-size: 10.5px; color: #64748B; font-weight: 600; }
            .table-container { margin: 0 0 24px 0; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th { background-color: #111827; color: #00D492; padding: 12px 16px; text-transform: uppercase; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-align: center; }
            .footer-note { margin: 24px 0; font-size: 10px; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 12px; display: flex; justify-content: space-between; }
          </style>
        </head>
        <body>
          <!-- Top Right Gerar PDF Button -->
          <button id="btn-gerar-pdf-page" onclick="openCustomizeModal()" class="no-print" style="position: absolute; top: 20px; right: 28px; background-color: #00D492; color: #162546; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 10px; border: none; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); font-family: inherit; transition: all 0.2s; z-index: 100;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
            <span>Gerar PDF</span>
          </button>

          <!-- Modal Overlay for PDF Personalization -->
          <div id="customize-pdf-modal" class="modal-overlay no-print" style="display: none; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px); z-index: 9999; align-items: center; justify-content: center; padding: 16px;">
            <div style="background: #FFFFFF; border-radius: 16px; width: 100%; max-width: 520px; padding: 24px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); border: 1px solid #E2E8F0; font-family: inherit; color: #0F172A; max-height: 90vh; overflow-y: auto;">
              <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #E2E8F0; padding-bottom: 14px; margin-bottom: 18px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(0, 212, 146, 0.15); display: flex; align-items: center; justify-content: center; color: #00D492;">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#162546" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
                  </div>
                  <div>
                    <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #162546;">Personalizar PDF</h3>
                    <p style="margin: 2px 0 0 0; font-size: 11px; color: #64748B;">Plano de Amortização</p>
                  </div>
                </div>
                <button onclick="closeCustomizeModal()" style="background: none; border: none; font-size: 20px; color: #94A3B8; cursor: pointer; padding: 4px; border-radius: 6px; font-weight: 700;">✕</button>
              </div>

              <div style="display: flex; flex-direction: column; gap: 14px; margin-bottom: 20px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div>
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">NOME DO CLIENTE</label>
                    <input id="input-modal-client" type="text" value="${client}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                  </div>
                  <div>
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">CPF DO CLIENTE</label>
                    <input id="input-modal-cpf" type="text" value="${cpf}" placeholder="000.000.000-00" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                  </div>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div>
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">ÓRGÃO / CONVÊNIO</label>
                    <input id="input-modal-orgao" type="text" value="${orgao}" placeholder="Ex: GOVERNO SP, INSS..." style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                  </div>
                  <div>
                    <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">VALIDADE DA PROPOSTA (DIAS)</label>
                    <input id="input-modal-validity" type="number" min="1" max="90" value="${defaultValidityDays}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                  </div>
                </div>

                <div style="border-top: 1px solid #F1F5F9; padding-top: 10px;">
                  <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">DADOS DO CONSULTOR</label>
                  <div style="display: flex; flex-direction: column; gap: 10px;">
                    <div>
                      <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">NOME</label>
                      <input id="input-modal-consultant" type="text" value="${consultant}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                      <div>
                        <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">E-MAIL</label>
                        <input id="input-modal-email" type="text" value="${email}" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                      </div>
                      <div>
                        <label style="display: block; font-size: 9px; font-weight: 700; color: #94A3B8; text-transform: uppercase; margin-bottom: 2px;">TELEFONE</label>
                        <input id="input-modal-phone" type="text" value="${phone}" placeholder="(00) 00000-0000" style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #CBD5E1; font-size: 12px; font-weight: 600; color: #0F172A; box-sizing: border-box; outline: none;" />
                      </div>
                    </div>
                  </div>
                </div>

                <div style="border-top: 1px solid #F1F5F9; padding-top: 10px;">
                  <label style="display: block; font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">FOTO DO CONSULTOR (PNG SEM FUNDO)</label>
                  <div style="display: flex; gap: 12px; align-items: center;">
                    <div id="consultant-photo-preview-box" style="width: 48px; height: 48px; border-radius: 10px; border: 1px dashed #CBD5E1; background: #F8FAFC; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0;">
                      <img id="consultant-photo-img-preview" src="${consultantPhoto}" style="width: 100%; height: 100%; object-fit: contain; display: ${consultantPhoto ? 'block' : 'none'};" />
                      <span id="consultant-photo-placeholder-icon" style="display: ${consultantPhoto ? 'none' : 'block'}; font-size: 18px; color: #94A3B8;">📷</span>
                    </div>
                    <div style="flex: 1; display: flex; flex-direction: column; gap: 4px;">
                      <input id="input-modal-photo-file" type="file" accept="image/*" style="display: none;" onchange="handlePhotoUpload(event)" />
                      <button onclick="document.getElementById('input-modal-photo-file').click()" style="background: #F1F5F9; color: #334155; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px 10px; font-size: 11px; font-weight: 700; cursor: pointer; text-align: center; width: fit-content;">Selecionar Foto</button>
                      <div style="display: flex; gap: 12px; align-items: center; margin-top: 2px;">
                        <button id="btn-remove-photo" onclick="removePhoto()" style="background: none; border: none; color: #EF4444; font-size: 10px; font-weight: 700; cursor: pointer; padding: 0; display: ${consultantPhoto ? 'inline-block' : 'none'};">Remover foto</button>
                        <label style="display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: #475569; cursor: pointer;">
                          <input id="check-show-photo" type="checkbox" ${consultantPhoto ? 'checked' : ''} style="width: 14px; height: 14px; accent-color: #00D492; cursor: pointer;" />
                          Mostrar no PDF
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                <div style="border-top: 1px solid #F1F5F9; padding-top: 10px; display: flex; flex-direction: column; gap: 8px;">
                  <label style="font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">OPÇÕES DE EXIBIÇÃO</label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-card-contrato" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir VALOR DO CONTRATO
                  </label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-card-prazo" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir DURAÇÃO
                  </label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-card-parcela" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir PARCELA MÉDIA
                  </label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-card-taxa" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir TAXA A.M.
                  </label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-consultant" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir Informações do Consultor
                  </label>

                  <label style="display: flex; align-items: center; gap: 10px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">
                    <input id="check-show-footer" type="checkbox" checked style="width: 16px; height: 16px; accent-color: #00D492; cursor: pointer;" />
                    Exibir Rodapé Legal
                  </label>
                </div>
              </div>

              <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid #E2E8F0; padding-top: 14px;">
                <button onclick="closeCustomizeModal()" style="background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 700; cursor: pointer;">Cancelar</button>
                <button onclick="applyPDFCustomization()" style="background: #00D492; color: #162546; border: none; border-radius: 8px; padding: 8px 18px; font-size: 12px; font-weight: 800; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.08);">Aplicar Personalização</button>
              </div>
            </div>
          </div>
          <div class="pdf-header">
            <!-- Top Branding Header -->
            <div id="branding-logo-header" style="display: flex; align-items: center; justify-content: center; gap: 16px; padding-bottom: 16px; border-bottom: 1px solid #E2E8F0; margin-bottom: 40px;">
              <div style="display: flex; align-items: center; justify-content: center;">
                <img src="/logo.png" alt="SharkConsig" style="height: 38px; object-fit: contain;" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                <div style="display: none; align-items: center; gap: 6px; font-weight: 900; font-size: 22px; color: #162546;">
                  <span style="color: #00D492;">Shark</span>Consig
                </div>
              </div>
              <span style="color: #CBD5E1; font-size: 28px; font-weight: 300; margin: 0 4px;">|</span>
              <div style="display: flex; flex-direction: column; text-align: left;">
                <span style="font-size: 10px; color: #64748B; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; line-height: 1;">FORMALIZAÇÃO DE</span>
                <span style="font-size: 24px; font-weight: 900; color: #162546; letter-spacing: -0.5px; line-height: 1.1; text-transform: uppercase;">PROPOSTA</span>
              </div>
            </div>

            <!-- Main Dark Blue Banner Card -->
            <div id="header-banner-card" style="background-color: #162546 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; border-radius: 18px; padding: 20px 24px; color: #FFF; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); position: relative; overflow: visible;">
              <!-- Left: Client Details -->
              <div style="display: flex; align-items: center; gap: 16px;">
                <div style="width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid #F4C600; display: flex; align-items: center; justify-content: center; background: rgba(244, 198, 0, 0.1); color: #F4C600; font-weight: 900; font-size: 15px; flex-shrink: 0;">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                  </svg>
                </div>
                <div style="display: flex; flex-direction: column; text-align: left;">
                  <div class="client-name-display" style="font-weight: 900; font-size: 14px; text-transform: uppercase; color: #FFFFFF; letter-spacing: 0.5px; line-height: 1.2;">${client}</div>
                  <div class="client-meta-display" style="font-size: 11px; color: #94A3B8; margin-top: 3px; font-weight: 600; display: flex; flex-direction: column; gap: 2px;">
                    <span class="cpf-display">${cpf ? 'CPF: ' + formatMaskedCPF(cpf) : ''}</span>
                    <span class="orgao-display">${orgao ? 'Órgão: ' + orgao : ''}</span>
                  </div>
                </div>
              </div>

              <!-- Center: Consultant Photo Banner -->
              <div id="consultant-photo-banner" style="display: ${consultantPhoto ? 'flex' : 'none'}; align-items: flex-end; justify-content: center; position: absolute; left: 50%; transform: translateX(-50%); bottom: 0; height: 140px; pointer-events: none; z-index: 10;">
                <img id="banner-consultant-photo-img" src="${consultantPhoto}" style="max-height: 140px; height: 140px; width: auto; object-fit: contain; object-position: bottom;" />
              </div>

              <!-- Right: Consultant Details -->
              <div id="consultant-info-banner" style="display: flex; flex-direction: column; text-align: right; align-items: flex-end; gap: 4px; border-left: 1px solid rgba(255, 255, 255, 0.15); padding-left: 20px;">
                <div class="consultant-name-display" style="color: #F4C600; font-weight: 900; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">${consultant}</div>
                <div style="display: flex; align-items: center; gap: 6px; color: #E2E8F0; font-size: 11px; font-weight: 500;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect width="20" height="16" x="2" y="4" rx="2"></rect>
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>
                  </svg>
                  <span class="email-display">${email}</span>
                </div>
                <div class="phone-wrapper" style="display: ${phone ? 'flex' : 'none'}; align-items: center; gap: 6px; color: #E2E8F0; font-size: 11px; font-weight: 500;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F4C600" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                  </svg>
                  <span class="phone-display">${phone}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="metrics-grid">
            <div class="metric-card" id="metric-card-contrato">
              <div class="metric-label">${resumoAmortizacao ? 'VALOR P/ CLIENTE' : 'VALOR DO CONTRATO'}</div>
              <div class="metric-value">${formatBRL(resumoAmortizacao ? valorBolso : valorLiberado)}</div>
            </div>
            <div class="metric-card" id="metric-card-prazo">
              <div class="metric-label">${resumoAmortizacao ? 'PRAZO REMANESCENTE' : 'DURAÇÃO'}</div>
              <div class="metric-value metric-highlight">${term} meses</div>
            </div>
            <div class="metric-card" id="metric-card-parcela">
              <div class="metric-label">${resumoAmortizacao ? 'PARCELA' : 'PARCELA MÉDIA'}</div>
              <div class="metric-value">${formatBRL(pmt)}</div>
            </div>
            <div class="metric-card" id="metric-card-taxa">
              <div class="metric-label">${resumoAmortizacao ? 'SALDO P/ PORT' : 'TAXA A.M.'}</div>
              <div class="metric-value">${resumoAmortizacao ? formatBRL(resumoAmortizacao.saldoParaPort) : formatPercent(tx, 2)}</div>
            </div>
          </div>

          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>PRAZO</th>
                  <th>FIXA EM FOLHA</th>
                  <th>AMORTIZADAS</th>
                  <th>VALOR AMORTIZAÇÕES</th>
                  <th>TOTAL MÊS</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>

          <div class="footer-note" style="margin: 24px 32px; font-size: 10px; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 12px; display: flex; flex-direction: column; gap: 6px;">
            <div style="display: flex; flex-direction: column; gap: 3px; font-size: 10px; color: #475569; line-height: 1.4;">
              <div>• Cálculos de amortização de parcela são diários e sofrem alteração.</div>
              <div>• Proposta válida até <span class="validity-date-display">${validityDateStr}</span>, sujeita a alteração sem aviso prévio.</div>
              <div>• A taxa de juros final e a redução do valor da parcela poderão sofrer oscilações a critério das instituições bancárias.</div>
            </div>
          </div>

          <script>
            var currentPhotoData = "${consultantPhoto}";

            function handlePhotoUpload(e) {
              var file = e.target.files[0];
              if (file) {
                var reader = new FileReader();
                reader.onload = function(evt) {
                  currentPhotoData = evt.target.result;
                  var imgPrev = document.getElementById('consultant-photo-img-preview');
                  var placeholder = document.getElementById('consultant-photo-placeholder-icon');
                  var removeBtn = document.getElementById('btn-remove-photo');
                  var checkShow = document.getElementById('check-show-photo');
                  if (imgPrev) { imgPrev.src = currentPhotoData; imgPrev.style.display = 'block'; }
                  if (placeholder) placeholder.style.display = 'none';
                  if (removeBtn) removeBtn.style.display = 'inline-block';
                  if (checkShow) checkShow.checked = true;
                };
                reader.readAsDataURL(file);
              }
            }

            function removePhoto() {
              currentPhotoData = "";
              var imgPrev = document.getElementById('consultant-photo-img-preview');
              var placeholder = document.getElementById('consultant-photo-placeholder-icon');
              var removeBtn = document.getElementById('btn-remove-photo');
              var checkShow = document.getElementById('check-show-photo');
              var fileInput = document.getElementById('input-modal-photo-file');
              if (imgPrev) { imgPrev.src = ""; imgPrev.style.display = 'none'; }
              if (placeholder) placeholder.style.display = 'block';
              if (removeBtn) removeBtn.style.display = 'none';
              if (checkShow) checkShow.checked = false;
              if (fileInput) fileInput.value = "";
            }

            function openCustomizeModal() {
              document.getElementById('customize-pdf-modal').style.display = 'flex';
            }
            function closeCustomizeModal() {
              document.getElementById('customize-pdf-modal').style.display = 'none';
            }
            function maskCPF(cpf) {
              if (!cpf) return '';
              var digits = cpf.replace(/\D/g, '');
              if (digits.length >= 11) {
                var d = digits.substring(0, 11);
                return d.substring(0, 3) + '.***.***-' + d.substring(9, 11);
              }
              if (digits.length >= 3) {
                var end = digits.length > 3 ? digits.substring(digits.length - 2) : '**';
                return digits.substring(0, 3) + '.***.***-' + end;
              }
              return cpf.replace(/^(\d{3})\.?\d{3}\.?\d{3}-?(\d{2})$/, '$1.***.***-$2');
            }

            function applyPDFCustomization() {
              var clientVal = document.getElementById('input-modal-client').value.trim();
              var cpfVal = document.getElementById('input-modal-cpf').value.trim();
              var orgaoVal = document.getElementById('input-modal-orgao').value.trim();
              var consultantVal = document.getElementById('input-modal-consultant').value.trim();
              var emailVal = document.getElementById('input-modal-email').value.trim();
              var phoneVal = document.getElementById('input-modal-phone').value.trim();
              var validityDaysVal = parseInt(document.getElementById('input-modal-validity').value) || 1;

              var showCardContrato = document.getElementById('check-show-card-contrato') ? document.getElementById('check-show-card-contrato').checked : true;
              var showCardPrazo = document.getElementById('check-show-card-prazo') ? document.getElementById('check-show-card-prazo').checked : true;
              var showCardParcela = document.getElementById('check-show-card-parcela') ? document.getElementById('check-show-card-parcela').checked : true;
              var showCardTaxa = document.getElementById('check-show-card-taxa') ? document.getElementById('check-show-card-taxa').checked : true;

              var showConsultant = document.getElementById('check-show-consultant').checked;
              var showFooter = document.getElementById('check-show-footer').checked;
              var showPhoto = document.getElementById('check-show-photo') ? document.getElementById('check-show-photo').checked : false;

              var d = new Date();
              d.setDate(d.getDate() + validityDaysVal);
              var day = String(d.getDate()).padStart(2, '0');
              var month = String(d.getMonth() + 1).padStart(2, '0');
              var year = d.getFullYear();
              var formattedValidityDate = day + '/' + month + '/' + year;

              var clientEls = document.querySelectorAll('.client-name-display');
              clientEls.forEach(function(el) { el.textContent = clientVal || 'CLIENTE'; });

              var maskedCpf = maskCPF(cpfVal);
              var cpfEls = document.querySelectorAll('.cpf-display');
              cpfEls.forEach(function(el) { el.textContent = cpfVal ? 'CPF: ' + maskedCpf : ''; });

              var orgaoEls = document.querySelectorAll('.orgao-display');
              orgaoEls.forEach(function(el) { 
                if (orgaoVal) {
                  el.textContent = 'Órgão: ' + orgaoVal;
                } else {
                  el.textContent = '';
                }
              });

              var consultantEls = document.querySelectorAll('.consultant-name-display');
              consultantEls.forEach(function(el) { el.textContent = consultantVal; });

              var emailEls = document.querySelectorAll('.email-display');
              emailEls.forEach(function(el) { el.textContent = emailVal; });

              var phoneEls = document.querySelectorAll('.phone-display');
              phoneEls.forEach(function(el) { el.textContent = phoneVal; });

              var phoneWrappers = document.querySelectorAll('.phone-wrapper');
              phoneWrappers.forEach(function(el) {
                el.style.display = phoneVal ? 'flex' : 'none';
              });

              var validityEls = document.querySelectorAll('.validity-date-display');
              validityEls.forEach(function(el) { el.textContent = formattedValidityDate; });

              var cardContrato = document.getElementById('metric-card-contrato');
              if (cardContrato) cardContrato.style.display = showCardContrato ? 'flex' : 'none';

              var cardPrazo = document.getElementById('metric-card-prazo');
              if (cardPrazo) cardPrazo.style.display = showCardPrazo ? 'flex' : 'none';

              var cardParcela = document.getElementById('metric-card-parcela');
              if (cardParcela) cardParcela.style.display = showCardParcela ? 'flex' : 'none';

              var cardTaxa = document.getElementById('metric-card-taxa');
              if (cardTaxa) cardTaxa.style.display = showCardTaxa ? 'flex' : 'none';

              var consultantBox = document.getElementById('consultant-info-banner');
              if (consultantBox) consultantBox.style.display = showConsultant ? 'flex' : 'none';

              var photoBox = document.getElementById('consultant-photo-banner');
              var photoImg = document.getElementById('banner-consultant-photo-img');
              if (photoBox) {
                if (showPhoto && currentPhotoData) {
                  if (photoImg) photoImg.src = currentPhotoData;
                  photoBox.style.display = 'flex';
                } else {
                  photoBox.style.display = 'none';
                }
              }

              var footerEl = document.querySelector('.footer-note');
              if (footerEl) footerEl.style.display = showFooter ? 'flex' : 'none';

              var proposalPayload = {
                cliente_cpf: cpfVal ? cpfVal.replace(/\D/g, '') : '',
                cliente_nome: clientVal || '',
                valor_contrato: ${vContrato},
                prazo_estrategia: ${przEst},
                parcela_media: ${pmMedia},
                taxa_am: ${txAm}
              };

              var proposalSaved = false;
              if (window.opener) {
                try {
                  if (typeof window.opener.saveCalculatorProposal === 'function') {
                    window.opener.saveCalculatorProposal(proposalPayload);
                    proposalSaved = true;
                  }
                } catch (e) {}
                if (!proposalSaved) {
                  try {
                    window.opener.postMessage({ type: 'SAVE_CALCULATOR_PROPOSAL', payload: proposalPayload }, '*');
                    proposalSaved = true;
                  } catch (e) {}
                }
              }
              if (!proposalSaved) {
                try {
                  if (typeof BroadcastChannel !== 'undefined') {
                    var bc = new BroadcastChannel('calculator_proposals_channel');
                    bc.postMessage({ type: 'SAVE_CALCULATOR_PROPOSAL', payload: proposalPayload });
                  }
                } catch (e) {}
              }

              closeCustomizeModal();

              setTimeout(function() {
                window.print();
              }, 150);
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Event handlers
  const handleParcelaChange = (vStr: string) => {
    setParcelaInput(vStr)
    setValorLiberadoInput("")
  }

  const handleCoeficienteChange = (vStr: string) => {
    setCoeficienteInput(vStr)
    setValorLiberadoInput("")
  }

  const handleLiberadoChange = (vStr: string) => {
    setValorLiberadoInput(vStr)
    const v = parseFormattedFloat(vStr)
    if (v > 0 && parcela > 0) {
      const calc = parcela / v
      setCoeficienteInput(Number.isFinite(calc) ? calc.toString() : "")
    } else {
      setCoeficienteInput("")
    }
  }

  return (
    <div className={cn("text-slate-800 flex-1 flex flex-col", isEmbedded ? "p-0 bg-transparent min-h-0" : "min-h-screen bg-slate-50")}>
      {!isEmbedded && <Header title="CALCULADORA" />}
      {/* Main Content Area */}
      <main className={cn("max-w-7xl mx-auto space-y-6 w-full", isEmbedded ? "p-0" : "p-6 md:p-8 lg:p-10")}>
        {/* TOP TABS NAVBAR */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
          <button
            onClick={() => setActiveTab("liberacao")}
            className={cn(
              "px-5 py-2.5 rounded-xl font-bold text-sm transition-all flex items-center gap-2",
              (activeTab === "liberacao" || activeTab === "amort_liberacao")
                ? "bg-slate-900 text-white shadow-md ring-2 ring-[#00D492]"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            )}
          >
            <Calculator className={cn("w-4 h-4", (activeTab === "liberacao" || activeTab === "amort_liberacao") ? "text-[#00D492]" : "")} />
            <span>Liberação de Crédito</span>
          </button>

          <button
            onClick={() => setActiveTab("cidadao")}
            className={cn(
              "px-5 py-2.5 rounded-xl font-bold text-sm transition-all flex items-center gap-2",
              activeTab === "cidadao"
                ? "bg-slate-900 text-white shadow-md ring-2 ring-[#00D492]"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            )}
          >
            <Calculator className={cn("w-4 h-4", activeTab === "cidadao" ? "text-[#00D492]" : "")} />
            <span>Calculadora do Cidadão</span>
          </button>

          <button
            onClick={() => setActiveTab("quitacao")}
            className={cn(
              "px-5 py-2.5 rounded-xl font-bold text-sm transition-all flex items-center gap-2",
              activeTab === "quitacao"
                ? "bg-slate-900 text-white shadow-md ring-2 ring-[#00D492]"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            )}
          >
            <Handshake className={cn("w-4 h-4", activeTab === "quitacao" ? "text-[#00D492]" : "")} />
            <span>Quitação</span>
          </button>

          <button
            onClick={() => setActiveTab("port_liberacao")}
            className={cn(
              "px-5 py-2.5 rounded-xl font-bold text-sm transition-all flex items-center gap-2",
              (activeTab === "port_liberacao" || activeTab === "amort_pos_port")
                ? "bg-slate-900 text-white shadow-md ring-2 ring-[#00D492]"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            )}
          >
            <ArrowLeftRight className={cn("w-4 h-4", (activeTab === "port_liberacao" || activeTab === "amort_pos_port") ? "text-[#00D492]" : "")} />
            <span>Portabilidade da Liberação</span>
          </button>
        </div>

        {/* VIEW 1: LIBERAÇÃO */}
        {activeTab === "liberacao" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COLUMN: PREMISSAS & VALOR PARA O CLIENTE */}
              <div className="lg:col-span-7 space-y-6">
                {/* PREMISSAS CARD */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
                  <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                    <FileText className="w-4 h-4 text-[#00D492]" />
                    <span>PREMISSAS</span>
                  </div>

                  {/* MARGENS DO CLIENTE (quando acessado via simulação do cliente) */}
                  {clientMargins && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Margens do Cliente (Clique para selecionar)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleParcelaChange(clientMargins.principal ? clientMargins.principal.toFixed(2).replace(".", ",") : "0,00")}
                          className="text-left p-2.5 bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 rounded-lg transition-all group cursor-pointer shadow-2xs"
                        >
                          <span className="block text-[10px] font-bold text-slate-400 group-hover:text-emerald-700 uppercase">Margem Principal</span>
                          <span className="block text-sm font-bold text-slate-800 group-hover:text-emerald-900">{formatBRL(clientMargins.principal || 0)}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleParcelaChange(clientMargins.cartaoConsignado ? clientMargins.cartaoConsignado.toFixed(2).replace(".", ",") : "0,00")}
                          className="text-left p-2.5 bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 rounded-lg transition-all group cursor-pointer shadow-2xs"
                        >
                          <span className="block text-[10px] font-bold text-slate-400 group-hover:text-emerald-700 uppercase">Cartão Consignado</span>
                          <span className="block text-sm font-bold text-slate-800 group-hover:text-emerald-900">{formatBRL(clientMargins.cartaoConsignado || 0)}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleParcelaChange(clientMargins.cartaoBeneficio ? clientMargins.cartaoBeneficio.toFixed(2).replace(".", ",") : "0,00")}
                          className="text-left p-2.5 bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 rounded-lg transition-all group cursor-pointer shadow-2xs"
                        >
                          <span className="block text-[10px] font-bold text-slate-400 group-hover:text-emerald-700 uppercase">Cartão Benefício</span>
                          <span className="block text-sm font-bold text-slate-800 group-hover:text-emerald-900">{formatBRL(clientMargins.cartaoBeneficio || 0)}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                        PARCELA / MARGEM (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={parcelaInput}
                        onChange={(e) => handleParcelaChange(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        placeholder="1000"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                        COEFICIENTE
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={coeficienteInput}
                        onChange={(e) => handleCoeficienteChange(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        placeholder="0.020"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                        VALOR LIBERADO (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={valorLiberadoInput !== "" ? valorLiberadoInput : (valorLiberado > 0 ? (Math.round(valorLiberado * 100) / 100).toString() : "")}
                        onChange={(e) => handleLiberadoChange(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        placeholder="50000"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                        PRAZO (MESES)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={prazoInput}
                        onChange={(e) => setPrazoInput(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        placeholder="120"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                        IOF (%)
                      </label>
                      <select
                        value={iofPercent}
                        onChange={(e) => setIofPercent(parseFloat(e.target.value) || 5)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                      >
                        <option value={5.0}>5%</option>
                        <option value={8.0}>8%</option>
                      </select>
                    </div>
                  </div>

                  {/* VALOR PARA O CLIENTE BOX */}
                  <div className="bg-[#00D492]/10 border border-[#00D492]/30 rounded-xl p-4 space-y-3">
                    <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase">
                      <DollarSign className="w-4 h-4 text-[#00D492]" />
                      <span>VALOR PARA O CLIENTE (CALCULAR PRAZO FIXO)</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        QUANTO O CLIENTE FICA NO BOLSO (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={valorBolsoInput}
                        onChange={(e) => {
                          setValorBolsoInput(e.target.value)
                          if (e.target.value) {
                            setSelectedPlanTerm(null)
                          }
                        }}
                        placeholder="Deixe vazio se não amortiza"
                        className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2.5 text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#00D492] shadow-inner"
                      />
                    </div>

                    <p className="text-[11px] font-medium text-slate-600 italic">
                      Antecipação = Liberado - Valor cliente · roda na tabela Price do Contrato+IOF
                    </p>
                  </div>
                </div>

                {/* PLANO DE AMORTIZAÇÃO GRID */}
                {!valorBolsoInput?.trim() && (
                  <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                        <TableIcon className="w-4 h-4 text-[#00D492]" />
                        <span>PLANO DE AMORTIZAÇÃO</span>
                      </div>
                      <p className="text-xs text-slate-500">
                        A partir do valor já liberado — quanto sobra de prazo e parcela média ao escolher cada opção
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {planosAmortizacao
                        .filter((p) => {
                          const roundCoef = Math.round(coeficiente * 100000) / 100000
                          const isSpecialCoef = roundCoef >= 0.039 && roundCoef <= 0.0455
                          if (isSpecialCoef) {
                            return p.term === 12 || p.term === 24
                          }
                          return true
                        })
                        .map((p) => {
                        const isSelected = selectedPlanTerm === p.term
                        return (
                          <button
                            key={p.term}
                            onClick={() => {
                              setSelectedPlanTerm(p.term)
                            }}
                            className={cn(
                              "p-4 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1",
                              isSelected
                                ? "bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-[#00D492]"
                                : "bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                            )}
                          >
                            <span className="text-xl font-extrabold tracking-tight">
                              {p.term}x
                            </span>
                            <span className={cn(
                              "text-[12px] font-semibold",
                              isSelected ? "text-[#00D492]" : "text-slate-500"
                            )}>
                              Taxa {formatPercent(p.taxa, 2)}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: RESULTADO & RESUMO AMORTIZAÇÃO */}
              <div className="lg:col-span-5 space-y-3">
                {/* 4 Theme Switcher Buttons (Only for Administrador and Supervisor) */}
                {canChangeTheme && (
                  <div className="flex items-center gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl text-xs overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setResultTheme("clean")}
                      className={cn(
                        "flex-1 py-1.5 px-2.5 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                        resultTheme === "clean"
                          ? "bg-white text-slate-900 shadow-sm border border-slate-300"
                          : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                      )}
                      title="Modelo 1: Padrão / Clean (Primeiro envio oficial)"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#00D492]" />
                      <span>1. Padrão</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultTheme("ticket")}
                      className={cn(
                        "flex-1 py-1.5 px-2.5 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                        resultTheme === "ticket"
                          ? "bg-emerald-700 text-white shadow-sm border border-emerald-800"
                          : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                      )}
                      title="Modelo 2: Destaque Verde / Aprovação Rápida"
                    >
                      <Receipt className="w-3.5 h-3.5 text-emerald-200" />
                      <span>2. Card Verde</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultTheme("compact")}
                      className={cn(
                        "flex-1 py-1.5 px-2.5 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                        resultTheme === "compact"
                          ? "bg-[#0F172B] text-white shadow-sm border border-[#0F172B]"
                          : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                      )}
                      title="Modelo 3: Resumo Executivo / Cartão Compacto"
                    >
                      <LayoutGrid className="w-3.5 h-3.5 text-slate-300" />
                      <span>3. Compacto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultTheme("vip")}
                      className={cn(
                        "flex-1 py-1.5 px-2.5 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                        resultTheme === "vip"
                          ? "bg-slate-950 text-amber-400 shadow-sm border border-amber-500/50"
                          : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                      )}
                      title="Modelo 4: Destaque VIP (Dark Mode de Alto Impacto)"
                    >
                      <span>4. VIP</span>
                    </button>
                  </div>
                )}

                {/* THEME 1: PADRÃO / CLEAN */}
                {resultTheme === "clean" && (
                  <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
                    <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                      <Calculator className="w-4 h-4 text-[#00D492]" />
                      <span>RESULTADO</span>
                    </div>

                    {/* Black Banner Metrics */}
                    <div>
                      <div className="bg-slate-900 text-white p-4 rounded-xl space-y-1 shadow-sm">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          VALOR LIBERADO
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                          {formatBRL(valorLiberado)}
                        </p>
                      </div>
                    </div>

                    {/* Summary Rows */}
                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">{activeResult.labelParcela}</span>
                        <span className="font-bold text-slate-900">{formatBRL(activeResult.parcela)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">Taxa implícita</span>
                        <span className="font-bold text-slate-900">{formatPercent(activeResult.taxa)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">Duração</span>
                        <span className="font-bold text-slate-900">{activeResult.prazo} meses</span>
                      </div>

                      {Boolean(valorBolsoInput?.trim()) && (
                        <div className="my-1.5 px-3 py-2 bg-[#79ABDE] border border-[#1B74CE] rounded-xl flex justify-between items-center">
                          <span className="font-bold text-slate-900">Valor em Mãos</span>
                          <span className="font-extrabold text-slate-950">{formatBRL(valorBolso)}</span>
                        </div>
                      )}
                    </div>

                    {/* RESUMO AMORTIZAÇÃO (If active) */}
                    {resumoAmortizacao && (
                      <div className="pt-2 space-y-4 border-t border-slate-200">
                        <div className="font-bold text-xs uppercase tracking-wider text-[#00D492]">
                          RESUMO AMORTIZAÇÃO
                        </div>

                        <div className="divide-y divide-slate-100 text-xs">
                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Valor p/ antecipação</span>
                            <span className="font-bold text-slate-900">
                              {formatBRL(resumoAmortizacao.valorAntecipacao)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Quanto antecipado</span>
                            <span className="font-bold text-slate-900">
                              {formatBRL(resumoAmortizacao.quantoAntecipado)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Parcelas quitadas</span>
                            <span className="font-bold text-slate-900">
                              {resumoAmortizacao.parcelasQuitadas} parcelas
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Remanescentes</span>
                            <span className="font-bold text-slate-900">
                              {resumoAmortizacao.remanescentes} meses
                            </span>
                          </div>
                        </div>

                        {/* SALDO PARA PORT */}
                        <div className="bg-slate-900 text-white p-4 rounded-xl space-y-1 shadow-md">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#00D492]">
                            SALDO PARA PORT
                          </p>
                          <p className="text-2xl font-black text-white tracking-tight">
                            {formatBRL(resumoAmortizacao.saldoParaPort)}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className={cn(
                      "pt-4 grid gap-2",
                      valorBolsoInput?.trim() ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
                    )}>
                      <button
                        onClick={() => setActiveTab("amort_liberacao")}
                        className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs py-3 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <TableIcon className="w-3.5 h-3.5 text-slate-600" />
                        <span>Tabela</span>
                      </button>

                      <button
                        onClick={() => setShowSummaryModal(true)}
                        className="bg-[#00D492] hover:bg-[#00b87f] text-slate-900 font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Resumo</span>
                      </button>

                      {!valorBolsoInput?.trim() && (
                        <>
                          <button
                            onClick={handleOpenCompareModal}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-600 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-950" />
                            <span>Comparar</span>
                          </button>

                          <button
                            onClick={handleGerarPDF}
                            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-slate-800 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#00D492]" />
                            <span>Ver Plano</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* THEME 2: DESTAQUE VIP (Dark Mode de Alto Impacto / Dourado & Verde Neon) */}
                {resultTheme === "vip" && (
                  <div className="bg-[#0B0F17] text-white rounded-2xl p-6 border-2 border-amber-500/50 shadow-2xl space-y-6 relative overflow-hidden">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider text-amber-400">
                        <span>RESULTADO</span>
                      </div>
                    </div>

                    {/* VIP Highlight Value Banner */}
                    <div>
                      <div className="bg-gradient-to-br from-slate-900 via-[#101927] to-[#0B0F17] border-2 border-amber-500/60 text-white p-5 rounded-xl space-y-1 shadow-[0_0_20px_rgba(245,158,11,0.15)] text-center sm:text-left">
                        <p className="text-[10px] font-black text-amber-400 uppercase tracking-widest">
                          VALOR TOTAL LIBERADO
                        </p>
                        <p className="text-2xl sm:text-3xl font-black text-[#00FF9D] tracking-tight drop-shadow-[0_0_12px_rgba(0,255,157,0.35)]">
                          {formatBRL(valorLiberado)}
                        </p>
                      </div>
                    </div>

                    {/* Summary Rows VIP */}
                    <div className="divide-y divide-slate-800 text-xs">
                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-medium text-slate-400">{activeResult.labelParcela}</span>
                        <span className="font-black text-white text-sm">{formatBRL(activeResult.parcela)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-medium text-slate-400">Taxa</span>
                        <span className="font-bold text-amber-400">{formatPercent(activeResult.taxa)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-medium text-slate-400">Duração</span>
                        <span className="font-bold text-white">{activeResult.prazo} meses</span>
                      </div>

                      {Boolean(valorBolsoInput?.trim()) && (
                        <div className="my-1.5 px-3 py-2 bg-emerald-950/80 border border-emerald-500/50 rounded-xl flex justify-between items-center text-emerald-200">
                          <span className="font-bold">Valor em Mãos</span>
                          <span className="font-black text-emerald-400">{formatBRL(valorBolso)}</span>
                        </div>
                      )}
                    </div>

                    {/* RESUMO AMORTIZAÇÃO (VIP) */}
                    {resumoAmortizacao && (
                      <div className="pt-2 space-y-4 border-t border-slate-800">
                        <div className="font-bold text-xs uppercase tracking-wider text-amber-400">
                          RESUMO AMORTIZAÇÃO
                        </div>

                        <div className="divide-y divide-slate-800 text-xs">
                          <div className="py-2 flex justify-between items-center">
                            <span className="text-slate-400">Valor p/ antecipação</span>
                            <span className="font-bold text-white">
                              {formatBRL(resumoAmortizacao.valorAntecipacao)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="text-slate-400">Quanto antecipado</span>
                            <span className="font-bold text-white">
                              {formatBRL(resumoAmortizacao.quantoAntecipado)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="text-slate-400">Parcelas quitadas</span>
                            <span className="font-bold text-white">
                              {resumoAmortizacao.parcelasQuitadas} parcelas
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="text-slate-400">Remanescentes</span>
                            <span className="font-bold text-white">
                              {resumoAmortizacao.remanescentes} meses
                            </span>
                          </div>
                        </div>

                        {/* SALDO PARA PORT */}
                        <div className="bg-slate-900 border border-amber-500/40 text-white p-4 rounded-xl space-y-1 shadow-md">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                            SALDO PARA PORT
                          </p>
                          <p className="text-2xl font-black text-[#00FF9D] tracking-tight">
                            {formatBRL(resumoAmortizacao.saldoParaPort)}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons VIP */}
                    <div className={cn(
                      "pt-4 grid gap-2",
                      valorBolsoInput?.trim() ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
                    )}>
                      <button
                        onClick={() => setActiveTab("amort_liberacao")}
                        className="bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-bold text-xs py-3 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <TableIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span>Tabela</span>
                      </button>

                      <button
                        onClick={() => setShowSummaryModal(true)}
                        className="bg-[#00D492] hover:bg-[#00b87f] text-slate-950 font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-950" />
                        <span>Resumo</span>
                      </button>

                      {!valorBolsoInput?.trim() && (
                        <>
                          <button
                            onClick={handleOpenCompareModal}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-600 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-950" />
                            <span>Comparar</span>
                          </button>

                          <button
                            onClick={handleGerarPDF}
                            className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-400 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-slate-950" />
                            <span>Ver Plano</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* THEME 3: DESTAQUE ESMERALDA / CARD VERDE (Visual Moderno e Sofisticado) */}
                {resultTheme === "ticket" && (
                  <div className="bg-white rounded-2xl p-6 border-2 border-emerald-600 shadow-sm space-y-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-emerald-700">
                        <Calculator className="w-4 h-4 text-emerald-600" />
                        <span>RESULTADO</span>
                      </div>
                    </div>

                    {/* Green Gradient Banner Metrics */}
                    <div>
                      <div className="bg-gradient-to-br from-emerald-900 to-slate-900 text-white p-4 rounded-xl space-y-1 shadow-sm border border-emerald-700/50">
                        <p className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                          VALOR LIBERADO
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                          {formatBRL(valorLiberado)}
                        </p>
                      </div>
                    </div>

                    {/* Summary Rows */}
                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">{activeResult.labelParcela}</span>
                        <span className="font-bold text-slate-900">{formatBRL(activeResult.parcela)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">Taxa</span>
                        <span className="font-bold text-emerald-700">{formatPercent(activeResult.taxa)}</span>
                      </div>

                      <div className="py-2.5 flex justify-between items-center">
                        <span className="font-semibold text-slate-500">Duração</span>
                        <span className="font-bold text-slate-900">{activeResult.prazo} meses</span>
                      </div>

                      {Boolean(valorBolsoInput?.trim()) && (
                        <div className="my-1.5 px-3 py-2 bg-emerald-50 border border-emerald-300 rounded-xl flex justify-between items-center">
                          <span className="font-bold text-emerald-900">Valor em Mãos</span>
                          <span className="font-extrabold text-emerald-950">{formatBRL(valorBolso)}</span>
                        </div>
                      )}
                    </div>

                    {/* RESUMO AMORTIZAÇÃO (If active) */}
                    {resumoAmortizacao && (
                      <div className="pt-2 space-y-4 border-t border-slate-200">
                        <div className="font-bold text-xs uppercase tracking-wider text-emerald-700">
                          RESUMO AMORTIZAÇÃO
                        </div>

                        <div className="divide-y divide-slate-100 text-xs">
                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Valor p/ antecipação</span>
                            <span className="font-bold text-slate-900">
                              {formatBRL(resumoAmortizacao.valorAntecipacao)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Quanto antecipado</span>
                            <span className="font-bold text-slate-900">
                              {formatBRL(resumoAmortizacao.quantoAntecipado)}
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Parcelas quitadas</span>
                            <span className="font-bold text-slate-900">
                              {resumoAmortizacao.parcelasQuitadas} parcelas
                            </span>
                          </div>

                          <div className="py-2 flex justify-between items-center">
                            <span className="font-semibold text-slate-500">Remanescentes</span>
                            <span className="font-bold text-slate-900">
                              {resumoAmortizacao.remanescentes} meses
                            </span>
                          </div>
                        </div>

                        {/* SALDO PARA PORT */}
                        <div className="bg-emerald-950 text-white p-4 rounded-xl space-y-1 shadow-md border border-emerald-800">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                            SALDO PARA PORT
                          </p>
                          <p className="text-2xl font-black text-white tracking-tight">
                            {formatBRL(resumoAmortizacao.saldoParaPort)}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className={cn(
                      "pt-4 grid gap-2",
                      valorBolsoInput?.trim() ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
                    )}>
                      <button
                        onClick={() => setActiveTab("amort_liberacao")}
                        className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs py-3 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <TableIcon className="w-3.5 h-3.5 text-slate-600" />
                        <span>Tabela</span>
                      </button>

                      <button
                        onClick={() => setShowSummaryModal(true)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Resumo</span>
                      </button>

                      {!valorBolsoInput?.trim() && (
                        <>
                          <button
                            onClick={handleOpenCompareModal}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-600 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-950" />
                            <span>Comparar</span>
                          </button>

                          <button
                            onClick={handleGerarPDF}
                            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-3 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-slate-800 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Ver Plano</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* THEME 4: RESUMO EXECUTIVO / CARTÃO COMPACTO (Foco nas 3 Informações Essenciais) */}
                {resultTheme === "compact" && (
                  <div className="bg-white rounded-2xl p-5 border-2 border-[#0F172B] shadow-md space-y-5">
                    {/* Compact Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider text-[#0F172B]">
                        <LayoutGrid className="w-4 h-4 text-[#0F172B]" />
                        <span>PROPOSTA</span>
                      </div>
                    </div>

                    {/* 3 Essential Metric Blocks */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-slate-100/90 border border-slate-300 rounded-xl p-3 text-center space-y-1">
                        <p className="text-[10px] font-extrabold text-[#0F172B] uppercase tracking-wider">
                          VALOR LIBERADO
                        </p>
                        <p className="text-base sm:text-lg font-black text-[#0F172B] tracking-tight">
                          {formatBRL(valorLiberado)}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center space-y-1">
                        <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                          PARCELA
                        </p>
                        <p className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                          {formatBRL(activeResult.parcela)}
                        </p>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center space-y-1">
                        <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                          PRAZO
                        </p>
                        <p className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                          {activeResult.prazo}x
                        </p>
                      </div>
                    </div>

                    {/* Compact Secondary Summary */}
                    <div className="flex items-center justify-between text-xs px-2 text-slate-600 font-medium border-t border-slate-100 pt-3">
                      <span>Taxa: <strong className="text-slate-900 font-bold">{formatPercent(activeResult.taxa)}</strong></span>
                      {Boolean(valorBolsoInput?.trim()) && (
                        <span>No bolso: <strong className="text-[#0F172B] font-bold">{formatBRL(valorBolso)}</strong></span>
                      )}
                    </div>

                    {/* RESUMO AMORTIZAÇÃO (Compact) */}
                    {resumoAmortizacao && (
                      <div className="pt-2 space-y-3 border-t border-slate-200">
                        <div className="font-bold text-xs uppercase tracking-wider text-[#0F172B]">
                          RESUMO AMORTIZAÇÃO
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 block">Antecipação</span>
                            <span className="font-bold text-slate-900">{formatBRL(resumoAmortizacao.valorAntecipacao)}</span>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 block">Quitadas / Restam</span>
                            <span className="font-bold text-slate-900">{resumoAmortizacao.parcelasQuitadas}x / {resumoAmortizacao.remanescentes}m</span>
                          </div>
                        </div>

                        <div className="bg-[#0F172B] text-white p-3 rounded-xl flex items-center justify-between shadow-sm">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">Saldo Port:</span>
                          <span className="text-lg font-black text-white">{formatBRL(resumoAmortizacao.saldoParaPort)}</span>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons Compact */}
                    <div className={cn(
                      "pt-3 grid gap-2",
                      valorBolsoInput?.trim() ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
                    )}>
                      <button
                        onClick={() => setActiveTab("amort_liberacao")}
                        className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <TableIcon className="w-3.5 h-3.5 text-slate-600" />
                        <span>Tabela</span>
                      </button>

                      <button
                        onClick={() => setShowSummaryModal(true)}
                        className="bg-[#00D492] hover:bg-[#00b87f] text-slate-900 font-bold text-xs py-2.5 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Resumo</span>
                      </button>

                      {!valorBolsoInput?.trim() && (
                        <>
                          <button
                            onClick={handleOpenCompareModal}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-2.5 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-amber-600 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-950" />
                            <span>Comparar</span>
                          </button>

                          <button
                            onClick={handleGerarPDF}
                            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2.5 px-2 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1 border border-slate-800 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#00D492]" />
                            <span>Ver Plano</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: AMORT. LIBERAÇÃO (PRICE TABLE SCHEDULE) */}
        {activeTab === "amort_liberacao" && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setActiveTab("liberacao")}
                className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-2 shadow-md hover:shadow transition-all border border-slate-700"
              >
                <ArrowLeft className="w-4 h-4 text-[#00D492]" />
                <span>Voltar para Liberação</span>
              </button>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Amort. Liberação
              </h1>
            </div>

            {/* Header Summary Banner */}
            <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-md flex flex-wrap items-center justify-between gap-4 text-xs font-semibold">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Liberado:</span>
                <span className="text-[#00D492] font-bold">{formatBRL(valorLiberado)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Contrato+IOF:</span>
                <span className="text-[#00D492] font-bold">{formatBRL(contratoComIof)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Parcela:</span>
                <span className="text-[#00D492] font-bold">{formatBRL(activeResult.parcela)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Duração:</span>
                <span className="text-[#00D492] font-bold">{activeResult.prazo} meses</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Taxa:</span>
                <span className="text-[#00D492] font-bold">{formatPercent(activeResult.taxa)}</span>
              </div>
            </div>

            {/* Price Schedule Table Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-2 font-bold text-xs uppercase text-slate-700 tracking-wider">
                  <TableIcon className="w-4 h-4 text-[#00D492]" />
                  <span>TABELA PRICE — LIBERAÇÃO</span>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {activeTabelaPrice.length} parcelas geradas
                </span>
              </div>

              <div className="overflow-x-auto max-h-[600px] custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px] sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Nº PMT</th>
                      <th className="py-3 px-4">PARCELA</th>
                      <th className="py-3 px-4">PRINCIPAL</th>
                      <th className="py-3 px-4">JUROS</th>
                      <th className="py-3 px-4 text-right">SALDO DEVEDOR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {activeTabelaPrice.map((row) => {
                      const isQuitada = resumoAmortizacao && row.pmtNum > (activeResult.prazo - resumoAmortizacao.parcelasQuitadas)
                      return (
                        <tr 
                          key={row.pmtNum}
                          className={cn(
                            "hover:bg-slate-50 transition-colors",
                            isQuitada ? "bg-[#00D492]/10 text-slate-700" : "text-slate-800"
                          )}
                        >
                          <td className="py-2.5 px-4 font-bold text-slate-500">
                            {row.pmtNum}
                            {isQuitada && (
                              <span className="ml-2 text-[9px] bg-[#00D492]/20 text-emerald-900 px-1.5 py-0.5 rounded font-bold">
                                Quitada
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {formatBRL(row.parcela)}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-700">
                            {formatBRL(row.principal)}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-600">
                            {formatBRL(row.juros)}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-slate-900 text-right">
                            {formatBRL(row.saldoDevedor)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: PORTABILIDADE DA LIBERAÇÃO */}
        {activeTab === "port_liberacao" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COLUMN: PORTABILIDADE & PLANO DE AMORTIZAÇÃO */}
              <div className="lg:col-span-6 space-y-6">
                {/* PORTABILIDADE CARD */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
                  <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                    <ArrowLeftRight className="w-4 h-4 text-[#00D492]" />
                    <span>PORTABILIDADE</span>
                  </div>

                  {/* Green Handshake Banner */}
                  <div className="bg-[#00D492]/15 border border-[#00D492]/40 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-slate-800 flex-wrap">
                    <span className="flex items-center gap-1 text-slate-600">
                      <span>🔗 Da liberação —</span>
                    </span>
                    <span>Saldo: <strong className="text-slate-900">{formatBRL(saldoPort)}</strong></span>
                    <span className="text-slate-300">•</span>
                    <span>PMT: <strong className="text-slate-900">{formatBRL(pmtAtual)}</strong></span>
                    <span className="text-slate-300">•</span>
                    <span>Prazo: <strong className="text-slate-900">{nAtual} meses</strong></span>
                    <span className="text-slate-300">•</span>
                    <span>Taxa: <strong className="text-slate-900">{formatPercent(iAtual)}</strong></span>
                  </div>

                  <div className="space-y-4">
                    <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      NOVA PROPOSTA
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          NOVA TAXA (% A.M.)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={novaTaxaInput}
                          onChange={(e) => setNovaTaxaInput(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          placeholder="0,15"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          NOVO PRAZO (MESES)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={novoPrazoInput}
                          onChange={(e) => setNovoPrazoInput(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          placeholder="96"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          NOVA PARCELA (R$)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={formatBRL(pmtNova).replace("R$", "").trim()}
                          className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 cursor-not-allowed"
                        />
                      </div>
                    </div>

                    {/* COEF PÓS-PORT DISPLAY */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                        COEF PÓS-PORT
                      </span>
                      <span className="text-base font-extrabold text-indigo-900">
                        {coefPosPort.toFixed(6)}
                      </span>
                    </div>

                    {/* Toggle Switch Amortização pós-port */}
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setAmortizacaoPosPort(!amortizacaoPosPort)}
                        className={cn(
                          "relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                          amortizacaoPosPort ? "bg-[#00D492]" : "bg-slate-300"
                        )}
                      >
                        <span
                          className={cn(
                            "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
                            amortizacaoPosPort ? "translate-x-5" : "translate-x-0"
                          )}
                        />
                      </button>
                      <span className="text-xs font-semibold text-slate-600">
                        Amortização pós-port
                      </span>
                    </div>

                    {amortizacaoPosPort && (
                      <div className="pt-1">
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          VALOR PARA O CLIENTE (R$)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={valorClientePortInput}
                          onChange={(e) => setValorClientePortInput(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          placeholder="2000"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* PLANO DE AMORTIZAÇÃO (NOVA PROPOSTA) */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                      <TableIcon className="w-4 h-4 text-[#00D492]" />
                      <span>PLANO DE AMORTIZAÇÃO</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {planosAmortizacaoPort.map((p) => {
                      const isSelected = novoPrazo === p.term
                      return (
                        <button
                          key={p.term}
                          type="button"
                          onClick={() => {
                            setNovoPrazoInput(p.term.toString())
                            setSelectedPlanTerm(p.term)
                          }}
                          className={cn(
                            "p-4 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-slate-400",
                            isSelected
                              ? "bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-[#00D492]"
                              : "bg-white text-slate-800 border-slate-200"
                          )}
                        >
                          <span className="text-lg font-extrabold tracking-tight">{p.term}x</span>
                          <span className={cn(
                            "text-[10px] font-semibold flex flex-col items-center gap-0.5",
                            isSelected ? "text-[#00D492]" : "text-slate-500"
                          )}>
                            <span>Taxa {formatPercent(p.taxa, 2)}</span>
                            <span>{p.term === novoPrazo ? "Parcela" : "Média"} {formatBRL(p.parcelaMedia)}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: COMPARATIVO & AÇÕES */}
              <div className="lg:col-span-6 space-y-6">
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
                  <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492]">
                    <Calculator className="w-4 h-4 text-[#00D492]" />
                    <span>COMPARATIVO</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* SITUAÇÃO ATUAL */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        SITUAÇÃO ATUAL
                      </p>
                      <p className="text-xl font-black text-slate-900">
                        {formatBRL(pmtAtual)}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {nAtual} parcelas · {formatPercent(iAtual)} a.m.
                      </p>
                      <p className="text-[11px] font-bold text-slate-700 pt-1">
                        Total: {formatBRL(totalAtualPort)}
                      </p>
                    </div>

                    {/* NOSSA PROPOSTA NOVO */}
                    <div className="bg-[#00D492]/10 border border-[#00D492]/40 rounded-xl p-4 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          NOSSA PROPOSTA
                        </p>
                        <span className="bg-[#00D492] text-slate-900 text-[9px] font-extrabold px-1.5 py-0.5 rounded">
                          NOVO
                        </span>
                      </div>
                      <p className="text-xl font-black text-slate-900">
                        {formatBRL(pmtNova)}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-600">
                        {novoPrazo} meses · {formatPercent(novaTaxaDecimal, 2)} a.m.
                      </p>
                      <p className="text-[11px] font-bold text-slate-800 pt-1">
                        Total: {formatBRL(totalNovoPort)}
                      </p>
                    </div>
                  </div>

                  {/* ECONOMIA MENSAL & ECONOMIA TOTAL BANNER */}
                  <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 shadow-md">
                    <div>
                      <p className="text-[10px] font-extrabold text-[#00D492] uppercase tracking-wider">
                        ECONOMIA MENSAL
                      </p>
                      <p className="text-2xl font-black text-[#00D492]">
                        {formatBRL(economiaMensal)}<span className="text-xs font-normal text-slate-300">/mês</span>
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="text-[10px] font-extrabold text-[#00D492] uppercase tracking-wider">
                        ECONOMIA TOTAL
                      </p>
                      <p className="text-2xl font-black text-[#00D492]">
                        {formatBRL(economiaTotal)}
                      </p>
                    </div>
                  </div>

                  {/* RESUMO AMORTIZAÇÃO PÓS-PORT */}
                  {amortizacaoPosPort && resumoAmortizacaoPort && (
                    <div className="pt-3 border-t border-slate-200 space-y-3">
                      <p className="text-[10px] font-extrabold text-[#00D492] uppercase tracking-wider">
                        RESUMO AMORTIZAÇÃO PÓS-PORT
                      </p>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between items-center py-1 border-b border-slate-100">
                          <span className="text-slate-600 font-medium">Valor p/ antecipação</span>
                          <span className="font-extrabold text-slate-900">{formatBRL(resumoAmortizacaoPort.valorAntecipacao)}</span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-slate-100">
                          <span className="text-slate-600 font-medium">Quanto antecipado</span>
                          <span className="font-extrabold text-slate-900">{formatBRL(resumoAmortizacaoPort.quantoAntecipado)}</span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-slate-100">
                          <span className="text-slate-600 font-medium">Parcelas quitadas</span>
                          <span className="font-extrabold text-slate-900">{resumoAmortizacaoPort.parcelasQuitadas} parcelas</span>
                        </div>
                        <div className="flex justify-between items-center py-1">
                          <span className="text-slate-600 font-medium">Remanescentes</span>
                          <span className="font-extrabold text-slate-900">{resumoAmortizacaoPort.remanescentes} meses</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* BOTÕES DE AÇÃO */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => setActiveTab("amort_pos_port")}
                    className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs px-5 py-3 rounded-xl transition-all shadow-sm flex items-center gap-2"
                  >
                    <TableIcon className="w-4 h-4 text-slate-500" />
                    <span>Ver amortização</span>
                  </button>

                  <button
                    onClick={() => setShowSummaryModal(true)}
                    className="bg-[#00D492] hover:bg-[#00b87f] text-slate-900 font-bold text-xs px-5 py-3 rounded-xl transition-all shadow-sm flex items-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Resumo completo</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: TABELA PRICE PÓS-PORTABILIDADE */}
        {activeTab === "amort_pos_port" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveTab("port_liberacao")}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-2 shadow-md hover:shadow transition-all border border-slate-700"
                >
                  <ArrowLeft className="w-4 h-4 text-[#00D492]" />
                  <span>Voltar para Portabilidade</span>
                </button>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                  Amort. pós Port
                </h1>
              </div>
            </div>

            {/* Top Black Metrics Banner */}
            <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center gap-6 text-xs shadow-md">
              <div>
                <span className="text-slate-400">Saldo port:</span>{" "}
                <strong className="text-[#00D492]">{formatBRL(saldoPort)}</strong>
              </div>
              <div>
                <span className="text-slate-400">Nova parcela:</span>{" "}
                <strong className="text-[#00D492]">{formatBRL(pmtNova)}</strong>
              </div>
              <div>
                <span className="text-slate-400">Prazo:</span>{" "}
                <strong className="text-[#00D492]">{novoPrazo} meses</strong>
              </div>
              <div>
                <span className="text-slate-400">Taxa:</span>{" "}
                <strong className="text-[#00D492]">{formatPercent(novaTaxaDecimal, 2)}</strong>
              </div>
            </div>

            {/* Price Table Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-2 font-bold text-xs uppercase text-slate-700 tracking-wider">
                  <TableIcon className="w-4 h-4 text-[#00D492]" />
                  <span>TABELA PRICE — PÓS-PORTABILIDADE</span>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {tabelaPricePosPort.length} parcelas geradas
                </span>
              </div>

              <div className="overflow-x-auto max-h-[600px] custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px] sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Nº PMT</th>
                      <th className="py-3 px-4">PARCELA</th>
                      <th className="py-3 px-4">PRINCIPAL</th>
                      <th className="py-3 px-4">JUROS</th>
                      <th className="py-3 px-4 text-right">SALDO DEVEDOR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {tabelaPricePosPort.map((row) => (
                      <tr key={row.pmtNum} className="hover:bg-slate-50 transition-colors text-slate-800">
                        <td className="py-2.5 px-4 font-bold text-slate-500">{row.pmtNum}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{formatBRL(row.parcela)}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-700">{formatBRL(row.principal)}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-600">{formatBRL(row.juros)}</td>
                        <td className="py-2.5 px-4 font-bold text-slate-900 text-right">{formatBRL(row.saldoDevedor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 5: CALCULADORA DO CIDADÃO (BACEN) */}
        {activeTab === "cidadao" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
              <div>
                <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492] mb-2">
                  <Calculator className="w-4 h-4 text-[#00D492]" />
                  <span>CALCULADORA DO CIDADÃO (BACEN)</span>
                </div>
                <p className="text-xs text-slate-500">
                  Preencha 3 dos 4 campos abaixo — deixe em branco o que você quer descobrir. Funciona igual a calculadora do cidadão do Banco Central (Tabela Price).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                    VALOR FINANCIADO / SALDO (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cidadaoPvInput}
                    onChange={(e) => setCidadaoPvInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    placeholder="deixe em branco para calcular"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                    PARCELA (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cidadaoPmtInput}
                    onChange={(e) => setCidadaoPmtInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    placeholder="deixe em branco para calcular"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                    PRAZO (MESES)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cidadaoPrazoInput}
                    onChange={(e) => setCidadaoPrazoInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    placeholder="deixe em branco para calcular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                    TAXA (% A.M.)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cidadaoTaxaInput}
                    onChange={(e) => setCidadaoTaxaInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    placeholder="deixe em branco para calcular"
                  />
                </div>
              </div>
            </div>

            {/* RESULTS OR WARNING BANNER */}
            {cidadaoCalculo.status === "invalid_count" && (
              <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl p-4 text-center text-sm font-semibold">
                Deixe um dos 4 campos em branco — esse é o que será calculado.
              </div>
            )}

            {cidadaoCalculo.status === "success" && (
              <div className="bg-white rounded-2xl p-8 border-2 border-[#00D492] shadow-sm space-y-2">
                <div className="flex items-center justify-start gap-2 text-xs font-bold uppercase tracking-wider text-[#00D492]">
                  <CheckCircle2 className="w-4 h-4 text-[#00D492]" />
                  <span>RESULTADO</span>
                </div>
                <div className="text-center pt-2">
                  <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
                    {cidadaoCalculo.label}
                  </p>
                  <p className="text-3xl sm:text-4xl font-extrabold text-slate-900">
                    {cidadaoCalculo.value}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW 6: CALCULADORA DE QUITAÇÃO */}
        {activeTab === "quitacao" && (
          <div className="space-y-6">
            {/* Cabeçalho da Tela de Quitação */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-[#00D492] mb-2">
                <Handshake className="w-4 h-4 text-[#00D492]" />
                <span>CALCULADORA DE QUITAÇÃO</span>
              </div>
              <p className="text-xs text-slate-500">
                Compare um ou mais contratos atuais com a nossa proposta e veja a economia obtida.
              </p>
            </div>

            {/* BLOCOS 1 E 2 LADO A LADO */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* BLOCO 1 — SITUAÇÃO ATUAL */}
              <div className="lg:col-span-7 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between space-y-5">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                          Situação Atual
                        </h3>
                        <p className="text-xs text-slate-500">
                          Informe os contratos que serão quitados.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Cabeçalho das colunas (desktop) */}
                  <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-1 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <div className="col-span-2">Contrato</div>
                    <div className="col-span-3">Parcela atual</div>
                    <div className="col-span-3">Prazo restante</div>
                    <div className="col-span-3">Saldo devedor</div>
                    <div className="col-span-1 text-center"></div>
                  </div>

                  {/* Lista dinâmica de contratos */}
                  <div className="space-y-3">
                    {quitacaoContratos.map((contrato, idx) => (
                      <div
                        key={contrato.id}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-3 items-center bg-slate-50/70 sm:bg-transparent p-3 sm:p-0 rounded-xl sm:rounded-none border border-slate-100 sm:border-0"
                      >
                        <div className="sm:col-span-2 flex items-center justify-between">
                          <span className="text-xs sm:text-[13px] font-bold text-slate-800">
                            Contrato {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveQuitacaoContrato(contrato.id)}
                            className="sm:hidden p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title={quitacaoContratos.length <= 1 ? "Limpar contrato" : "Remover contrato"}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="sm:hidden block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            Parcela atual
                          </label>
                          <div className="relative flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                            <span className="pl-2.5 text-xs font-bold text-slate-500 select-none">R$</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={contrato.parcelaInput}
                              onChange={(e) => handleUpdateQuitacaoContrato(contrato.id, "parcelaInput", e.target.value)}
                              placeholder="0,00"
                              className="w-full bg-transparent px-2 py-2 text-sm font-semibold text-slate-900 focus:outline-none text-right tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="sm:hidden block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            Prazo restante
                          </label>
                          <div className="relative flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={contrato.prazoInput}
                              onChange={(e) => handleUpdateQuitacaoContrato(contrato.id, "prazoInput", e.target.value.replace(/[^\d.,]/g, ""))}
                              placeholder="0"
                              className="w-full bg-transparent pl-2.5 pr-1 py-2 text-sm font-semibold text-slate-900 focus:outline-none tabular-nums"
                            />
                            <span className="pr-2.5 text-[11px] font-semibold text-slate-500 select-none">meses</span>
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="sm:hidden block text-[10px] font-bold text-slate-500 uppercase mb-1">
                            Saldo devedor
                          </label>
                          <div className="relative flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                            <span className="pl-2.5 text-xs font-bold text-slate-500 select-none">R$</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={contrato.saldoInput}
                              onChange={(e) => handleUpdateQuitacaoContrato(contrato.id, "saldoInput", e.target.value)}
                              placeholder="0,00"
                              className="w-full bg-transparent px-2 py-2 text-sm font-semibold text-slate-900 focus:outline-none text-right tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="hidden sm:flex sm:col-span-1 justify-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveQuitacaoContrato(contrato.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title={quitacaoContratos.length <= 1 ? "Limpar contrato" : "Remover contrato"}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleAddQuitacaoContrato}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Adicionar contrato</span>
                    </button>
                  </div>
                </div>

                {/* Consolidado — Situação Atual (sem Prazo final) */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                    <LayoutGrid className="w-4 h-4 text-slate-600" />
                    <span>Consolidado — Situação Atual</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="bg-white border border-slate-200/80 rounded-lg p-2.5">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Parcela total
                      </span>
                      <span className="block text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                        {formatBRL(quitacaoStats.parcelaTotalAtual)}
                      </span>
                    </div>

                    <div className="bg-white border border-slate-200/80 rounded-lg p-2.5">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Prazo médio
                      </span>
                      <span className="block text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                        {quitacaoStats.formatMesesValue(quitacaoStats.prazoMedioAtual)}
                      </span>
                    </div>

                    <div className="bg-white border border-slate-200/80 rounded-lg p-2.5">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Saldo devedor total
                      </span>
                      <span className="block text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                        {formatBRL(quitacaoStats.saldoDevedorTotalAtual)}
                      </span>
                    </div>

                    <div className="bg-white border border-slate-200/80 rounded-lg p-2.5">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Total a pagar
                      </span>
                      <span className="block text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                        {formatBRL(quitacaoStats.totalAPagarAtual)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BLOCO 2 — NOSSA PROPOSTA */}
              <div className="lg:col-span-5 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between space-y-5">
                <div className="space-y-5">
                  <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                        Nossa Proposta
                      </h3>
                      <p className="text-xs text-slate-500">
                        Simule a nova condição da operação.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <label className="text-xs sm:text-[13px] font-bold text-slate-700">
                        Parcela otimizada
                      </label>
                      <div className="w-44 sm:w-48 flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                        <span className="pl-3 text-xs font-bold text-slate-500 select-none">R$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={quitacaoParcelaOtimizadaInput}
                          onChange={(e) => setQuitacaoParcelaOtimizadaInput(e.target.value)}
                          placeholder="0,00"
                          className="w-full bg-transparent px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none text-right tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <label className="text-xs sm:text-[13px] font-bold text-slate-700">
                        Duração (prazo)
                      </label>
                      <div className="w-44 sm:w-48 flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={quitacaoDuracaoInput}
                          onChange={(e) => setQuitacaoDuracaoInput(e.target.value.replace(/[^\d.,]/g, ""))}
                          placeholder="0"
                          className="w-full bg-transparent pl-3 pr-1 py-2 text-sm font-bold text-slate-900 focus:outline-none tabular-nums"
                        />
                        <span className="pr-3 text-xs font-semibold text-slate-500 select-none">meses</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <label className="text-xs sm:text-[13px] font-bold text-slate-700">
                        Total a pagar
                      </label>
                      <div className="w-44 sm:w-48 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-sm font-extrabold text-slate-900 text-right tabular-nums">
                        {formatBRL(quitacaoStats.totalAPagarProposta)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <label className="text-xs sm:text-[13px] font-bold text-slate-700 flex items-center gap-1.5">
                        <span>Troco em mãos</span>
                        <span className="text-[10px] font-semibold text-slate-400">(opcional)</span>
                        <span
                          title="Se preenchido com valor maior que zero, aparecerá na imagem comercial da proposta."
                          className="text-slate-400 hover:text-slate-600 cursor-help"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </span>
                      </label>
                      <div className="w-44 sm:w-48 flex items-center bg-slate-50 border border-slate-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-900">
                        <span className="pl-3 text-xs font-bold text-slate-500 select-none">R$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={quitacaoTrocoInput}
                          onChange={(e) => setQuitacaoTrocoInput(e.target.value)}
                          placeholder="0,00"
                          className="w-full bg-transparent px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none text-right tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-[11px] text-slate-500 leading-relaxed">
                  O <strong className="text-slate-700">Total a pagar</strong> da proposta é calculado automaticamente (<strong className="text-slate-700">Parcela otimizada × Duração</strong>) e fica oculto no resumo visual da imagem comercial, constando nas condições completas.
                </div>
              </div>
            </div>

            {/* BLOCO 3 — RESULTADO DA COMPARAÇÃO */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                      Resultado da Comparação
                    </h3>
                    <p className="text-xs text-slate-500">
                      Vantagens da nossa proposta em relação à situação atual.
                    </p>
                  </div>
                </div>

                {/* Indicador de quantos dos 3 critérios têm vantagem */}
                {quitacaoStats.hasComparison ? (
                  <div
                    className={cn(
                      "px-3.5 py-2 rounded-xl border text-xs font-extrabold flex items-center gap-2 shrink-0",
                      quitacaoStats.vantagensCount >= 2
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : quitacaoStats.vantagensCount === 1
                          ? "bg-amber-50 border-amber-200 text-amber-800"
                          : "bg-red-50 border-red-200 text-red-700"
                    )}
                  >
                    {quitacaoStats.vantagensCount >= 2 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {quitacaoStats.vantagensCount === 0
                        ? "0 de 3 critérios vantajosos — Operação não vantajosa"
                        : quitacaoStats.vantagensCount >= 2
                          ? `Vantagem em ${quitacaoStats.vantagensCount} de 3 critérios`
                          : "Vantagem em 1 de 3 critérios — Objetivo comercial: mín. 2 de 3"}
                    </span>
                  </div>
                ) : (
                  <div className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-xs font-semibold shrink-0">
                    Preencha os dois blocos para comparar os 3 critérios
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Critério 1: Economia na parcela */}
                {(() => {
                  const val = quitacaoStats.economiaParcela
                  const isPos = quitacaoStats.hasComparison && val > 0.005
                  const isNeg = quitacaoStats.hasComparison && val < -0.005
                  return (
                    <div
                      className={cn(
                        "rounded-xl border p-4 flex items-center justify-between gap-3 transition-colors",
                        isPos
                          ? "bg-emerald-50/60 border-emerald-200"
                          : isNeg
                            ? "bg-red-50/60 border-red-200"
                            : "bg-slate-50 border-slate-200"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                            isPos
                              ? "bg-emerald-100 text-emerald-700"
                              : isNeg
                                ? "bg-red-100 text-red-600"
                                : "bg-white border border-slate-200 text-slate-600"
                          )}
                        >
                          <Coins className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-600">
                            Economia na parcela
                          </span>
                          <span
                            className={cn(
                              "block text-xl sm:text-2xl font-black tracking-tight tabular-nums mt-0.5",
                              isPos
                                ? "text-emerald-700"
                                : isNeg
                                  ? "text-red-700"
                                  : "text-slate-900"
                            )}
                          >
                            {formatBRL(val)}
                          </span>
                        </div>
                      </div>
                      {quitacaoStats.hasComparison && (
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0",
                            isPos
                              ? "bg-emerald-600 text-white"
                              : isNeg
                                ? "bg-red-600 text-white"
                                : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {isPos ? "Vantagem" : isNeg ? "Desvantagem" : "Neutro"}
                        </span>
                      )}
                    </div>
                  )
                })()}

                {/* Critério 2: Redução no prazo */}
                {(() => {
                  const val = quitacaoStats.reducaoPrazo
                  const isPos = quitacaoStats.hasComparison && val > 0.001
                  const isNeg = quitacaoStats.hasComparison && val < -0.001
                  return (
                    <div
                      className={cn(
                        "rounded-xl border p-4 flex items-center justify-between gap-3 transition-colors",
                        isPos
                          ? "bg-emerald-50/60 border-emerald-200"
                          : isNeg
                            ? "bg-red-50/60 border-red-200"
                            : "bg-slate-50 border-slate-200"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                            isPos
                              ? "bg-emerald-100 text-emerald-700"
                              : isNeg
                                ? "bg-red-100 text-red-600"
                                : "bg-white border border-slate-200 text-slate-600"
                          )}
                        >
                          <Calendar className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-600">
                            Redução no prazo
                          </span>
                          <span
                            className={cn(
                              "block text-xl sm:text-2xl font-black tracking-tight tabular-nums mt-0.5",
                              isPos
                                ? "text-emerald-700"
                                : isNeg
                                  ? "text-red-700"
                                  : "text-slate-900"
                            )}
                          >
                            {quitacaoStats.formatMesesValue(val)}
                          </span>
                        </div>
                      </div>
                      {quitacaoStats.hasComparison && (
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0",
                            isPos
                              ? "bg-emerald-600 text-white"
                              : isNeg
                                ? "bg-red-600 text-white"
                                : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {isPos ? "Vantagem" : isNeg ? "Desvantagem" : "Neutro"}
                        </span>
                      )}
                    </div>
                  )
                })()}

                {/* Critério 3: Economia total */}
                {(() => {
                  const val = quitacaoStats.economiaTotal
                  const isPos = quitacaoStats.hasComparison && val > 0.005
                  const isNeg = quitacaoStats.hasComparison && val < -0.005
                  return (
                    <div
                      className={cn(
                        "rounded-xl border p-4 flex items-center justify-between gap-3 transition-colors",
                        isPos
                          ? "bg-emerald-50/60 border-emerald-200"
                          : isNeg
                            ? "bg-red-50/60 border-red-200"
                            : "bg-slate-50 border-slate-200"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                            isPos
                              ? "bg-emerald-100 text-emerald-700"
                              : isNeg
                                ? "bg-red-100 text-red-600"
                                : "bg-white border border-slate-200 text-slate-600"
                          )}
                        >
                          <PiggyBank className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-600">
                            Economia total
                          </span>
                          <span
                            className={cn(
                              "block text-xl sm:text-2xl font-black tracking-tight tabular-nums mt-0.5",
                              isPos
                                ? "text-emerald-700"
                                : isNeg
                                  ? "text-red-700"
                                  : "text-slate-900"
                            )}
                          >
                            {formatBRL(val)}
                          </span>
                        </div>
                      </div>
                      {quitacaoStats.hasComparison && (
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0",
                            isPos
                              ? "bg-emerald-600 text-white"
                              : isNeg
                                ? "bg-red-600 text-white"
                                : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {isPos ? "Vantagem" : isNeg ? "Desvantagem" : "Neutro"}
                        </span>
                      )}
                    </div>
                  )
                })()}
              </div>

              {/* Ações: Condições completas */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-start gap-3">
                <button
                  type="button"
                  onClick={() => setShowQuitacaoCondicoesCompletas((prev) => !prev)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-slate-500" />
                  <span>Condições Completas da Proposta</span>
                  {showQuitacaoCondicoesCompletas ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>
              </div>

              {/* Condições Completas (inclui Total a pagar da proposta e eventuais desvantagens) */}
              {showQuitacaoCondicoesCompletas && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 uppercase tracking-wider text-[11px]">
                      Condições Completas para Apresentação Pré-Contratação
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase">
                        Total a pagar (Nossa Proposta)
                      </span>
                      <span className="block text-sm font-extrabold text-slate-900 mt-0.5 tabular-nums">
                        {formatBRL(quitacaoStats.totalAPagarProposta)}
                      </span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase">
                        Diferença na Parcela
                      </span>
                      <span className={cn("block text-sm font-extrabold mt-0.5 tabular-nums", quitacaoStats.economiaParcela < 0 ? "text-red-700" : "text-slate-900")}>
                        {formatBRL(quitacaoStats.economiaParcela)}
                      </span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase">
                        Diferença no Prazo
                      </span>
                      <span className={cn("block text-sm font-extrabold mt-0.5 tabular-nums", quitacaoStats.reducaoPrazo < 0 ? "text-red-700" : "text-slate-900")}>
                        {quitacaoStats.formatMesesValue(quitacaoStats.reducaoPrazo)}
                      </span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-3">
                      <span className="block text-[10px] font-bold text-slate-500 uppercase">
                        Diferença no Total a Pagar
                      </span>
                      <span className={cn("block text-sm font-extrabold mt-0.5 tabular-nums", quitacaoStats.economiaTotal < 0 ? "text-red-700" : "text-slate-900")}>
                        {formatBRL(quitacaoStats.economiaTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* PRÉVIA DA IMAGEM COMERCIAL — ACERTO FÁCIL */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00D492]" />
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                    Imagem Comercial — Apresentação ao Cliente
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showQuitacaoLogo}
                    onClick={() => setShowQuitacaoLogo((prev) => !prev)}
                    className={cn(
                      "inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer",
                      showQuitacaoLogo
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    <span>Exibir logo Acerto Fácil</span>
                    <span
                      className={cn(
                        "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors",
                        showQuitacaoLogo ? "bg-emerald-600" : "bg-slate-300"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform",
                          showQuitacaoLogo ? "translate-x-3.5" : "translate-x-0.5"
                        )}
                      />
                    </span>
                  </button>
                  {quitacaoStats.hasComparison && quitacaoStats.vantagensCount > 0 && (
                    <span className="text-[11px] font-semibold text-slate-500">
                      Atualizada automaticamente com base nos dados preenchidos acima
                    </span>
                  )}
                </div>
              </div>

              {!quitacaoStats.hasComparison ? (
                <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-1.5">
                  <p className="text-sm font-bold text-slate-700">
                    Preencha ao menos um contrato na Situação Atual e os dados de Nossa Proposta
                  </p>
                  <p className="text-xs text-slate-500">
                    A imagem comercial da Acerto Fácil será montada automaticamente aqui, pronta para emissão.
                  </p>
                </div>
              ) : quitacaoStats.vantagensCount === 0 ? (
                <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-red-800 uppercase tracking-wide">
                      Operação Não Vantajosa
                    </h4>
                    <p className="text-xs font-medium text-red-700 leading-relaxed">
                      Nenhum dos três critérios (Economia na parcela, Redução no prazo ou Economia total) apresentou resultado positivo. Conforme regra comercial, esta operação não deve ser apresentada na imagem resumida ao cliente. Consulte os números completos em <strong>Condições Completas da Proposta</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <div ref={quitacaoPreviewOuterRef} className="w-full overflow-hidden flex justify-center py-1">
                  <div
                    className="mx-auto overflow-hidden shrink-0 rounded-[20px] shadow-lg"
                    style={{
                      width: `${Math.round(820 * quitacaoPreviewScale)}px`,
                      height: quitacaoImageHeight > 0 ? `${Math.ceil(quitacaoImageHeight * quitacaoPreviewScale)}px` : "auto"
                    }}
                  >
                    <div
                      style={{
                        width: "820px",
                        transform: `scale(${quitacaoPreviewScale})`,
                        transformOrigin: "top left"
                      }}
                    >
                      {(() => {
                        const benefits: Array<{
                          key: string
                          label: string
                          value: string
                          icon: "coins" | "calendar" | "piggy"
                        }> = []

                        if (quitacaoStats.hasVantagemParcela) {
                          benefits.push({
                            key: "parcela",
                            label: "Economia inicial na parcela",
                            value: formatBRL(quitacaoStats.economiaParcela),
                            icon: "coins"
                          })
                        }
                        if (quitacaoStats.hasVantagemPrazo) {
                          benefits.push({
                            key: "prazo",
                            label: "Redução no prazo",
                            value: quitacaoStats.formatMesesValue(quitacaoStats.reducaoPrazo),
                            icon: "calendar"
                          })
                        }
                        if (quitacaoStats.hasVantagemTotal) {
                          benefits.push({
                            key: "total",
                            label: "Economia total",
                            value: formatBRL(quitacaoStats.economiaTotal),
                            icon: "piggy"
                          })
                        }

                        const interFont = "var(--font-inter), 'Inter', sans-serif"

                        return (
                          <div
                            ref={quitacaoImageRef}
                            className="w-[820px] shrink-0 overflow-hidden select-none"
                            style={{
                              backgroundColor: "#F4F7FA",
                              fontFamily: interFont
                            }}
                          >
                            {/* TOPO INSTITUCIONAL ACERTO FÁCIL */}
                            <div
                              className="relative overflow-hidden px-8 py-6 flex items-center justify-between gap-6"
                              style={{
                                background: "linear-gradient(105deg, #061D36 0%, #0C3159 62%, #0F4073 100%)"
                              }}
                            >
                              {/* Curva decorativa verde Acerto Fácil */}
                              <div
                                className="pointer-events-none absolute -right-12 -bottom-16 w-72 h-48 rounded-full"
                                style={{
                                  background: "radial-gradient(circle at 40% 40%, #52D037 0%, #168C2E 58%, rgba(22, 140, 46, 0) 76%)",
                                  opacity: 0.92
                                }}
                              />
                              <div
                                className="pointer-events-none absolute right-20 -bottom-24 w-60 h-44 rounded-full"
                                style={{
                                  backgroundColor: "rgba(38, 179, 75, 0.25)"
                                }}
                              />

                              <div className="relative z-10 flex items-center justify-between gap-6 w-full">
                                <div className="min-w-0 flex-1">
                                  <div
                                    className="text-[29px] font-black tracking-tight leading-tight"
                                    style={{ color: "#FFFFFF" }}
                                  >
                                    Proposta de Quitação
                                  </div>
                                  <div
                                    className="text-[14.5px] font-medium leading-snug mt-1"
                                    style={{ color: "rgba(255,255,255,0.9)" }}
                                  >
                                    Solução para encerrar seus contratos e melhorar suas condições.
                                  </div>
                                </div>

                                {showQuitacaoLogo && (
                                  <>
                                    <div
                                      className="w-[1.5px] h-14 shrink-0"
                                      style={{ backgroundColor: "rgba(255,255,255,0.28)" }}
                                    />

                                    {/* Marca Acerto Fácil */}
                                    <div className="flex items-center justify-center shrink-0">
                                      <img
                                        src="/logo-acerto.png"
                                        alt="Acerto Fácil - Promotora de Crédito"
                                        className="h-12 w-auto object-contain block"
                                      />
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* CORPO DA IMAGEM COMERCIAL */}
                            <div className="px-7 py-6 space-y-5">
                              {/* BLOCOS 1 E 2 DA IMAGEM */}
                              <div className="grid grid-cols-2 gap-5 items-stretch">
                                {/* BLOCO 1 — SITUAÇÃO ATUAL */}
                                <div
                                  className="rounded-[18px] overflow-hidden flex flex-col"
                                  style={{
                                    backgroundColor: "#FFFFFF",
                                    border: "1.5px solid #D9E2EC",
                                    boxShadow: "0 6px 18px rgba(15, 23, 42, 0.05)"
                                  }}
                                >
                                  <div
                                    className="px-5 py-4 flex items-center gap-3.5"
                                    style={{
                                      backgroundColor: "#E8EFF6",
                                      borderBottom: "1px solid #D9E2EC"
                                    }}
                                  >
                                    <div
                                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: "#FFFFFF", border: "1px solid #CBD5E1", color: "#0F2942" }}
                                    >
                                      <FileText className="w-5 h-5" />
                                    </div>
                                    <div>
                                      <div className="text-[21px] font-black leading-tight" style={{ color: "#0B2239" }}>
                                        Situação Atual
                                      </div>
                                      <div className="text-[12.5px] font-medium mt-0.5" style={{ color: "#475569" }}>
                                        Consolidação dos contratos vigentes.
                                      </div>
                                    </div>
                                  </div>

                                  <div className="px-5 py-2 flex-1 flex flex-col justify-center">
                                    <div
                                      className="py-3.5 flex items-center justify-between gap-3"
                                      style={{ borderBottom: "1px solid #E2E8F0" }}
                                    >
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Parcela atual
                                      </span>
                                      <span className="text-[20px] font-black tabular-nums" style={{ color: "#0B2239" }}>
                                        {formatBRL(quitacaoStats.parcelaTotalAtual)}
                                      </span>
                                    </div>

                                    <div
                                      className="py-3.5 flex items-center justify-between gap-3"
                                      style={{ borderBottom: "1px solid #E2E8F0" }}
                                    >
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Prazo atual
                                      </span>
                                      <span className="text-[20px] font-black tabular-nums" style={{ color: "#0B2239" }}>
                                        {quitacaoStats.formatMesesValue(quitacaoStats.prazoMedioAtual)}
                                      </span>
                                    </div>

                                    <div
                                      className="py-3.5 flex items-center justify-between gap-3"
                                      style={{ borderBottom: "1px solid #E2E8F0" }}
                                    >
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Saldo devedor total
                                      </span>
                                      <span className="text-[20px] font-black tabular-nums" style={{ color: "#0B2239" }}>
                                        {formatBRL(quitacaoStats.saldoDevedorTotalAtual)}
                                      </span>
                                    </div>

                                    <div className="py-3.5 flex items-center justify-between gap-3">
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Total a pagar
                                      </span>
                                      <span className="text-[20px] font-black tabular-nums" style={{ color: "#0B2239" }}>
                                        {formatBRL(quitacaoStats.totalAPagarAtual)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* BLOCO 2 — NOSSA PROPOSTA (sem Total a pagar) */}
                                <div
                                  className="rounded-[18px] overflow-hidden flex flex-col"
                                  style={{
                                    backgroundColor: "#FFFFFF",
                                    border: "1.5px solid #96CFA0",
                                    boxShadow: "0 6px 18px rgba(14, 116, 40, 0.08)"
                                  }}
                                >
                                  <div
                                    className="relative overflow-hidden px-5 py-4 flex items-center gap-3.5"
                                    style={{
                                      background: "linear-gradient(110deg, #095C16 0%, #107E1E 62%, #29A832 100%)"
                                    }}
                                  >
                                    <div
                                      className="pointer-events-none absolute -right-8 -top-8 w-40 h-32 rounded-full"
                                      style={{ backgroundColor: "rgba(128, 232, 95, 0.25)" }}
                                    />
                                    <div
                                      className="relative z-10 w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                                      style={{ border: "2px solid rgba(255,255,255,0.88)", color: "#FFFFFF" }}
                                    >
                                      <CheckCircle2 className="w-5 h-5" />
                                    </div>
                                    <div className="relative z-10">
                                      <div className="text-[21px] font-black leading-tight" style={{ color: "#FFFFFF" }}>
                                        Nossa Proposta
                                      </div>
                                      <div className="text-[12.5px] font-medium mt-0.5" style={{ color: "rgba(255,255,255,0.92)" }}>
                                        Nova condição para quitação.
                                      </div>
                                    </div>
                                  </div>

                                  <div className="px-5 py-3 flex-1 flex flex-col justify-center gap-1">
                                    <div
                                      className="py-3.5 flex items-center justify-between gap-3"
                                      style={{ borderBottom: "1px solid #E2E8F0" }}
                                    >
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Parcela otimizada
                                      </span>
                                      <span className="text-[22px] font-black tabular-nums" style={{ color: "#0D6A1A" }}>
                                        {formatBRL(quitacaoStats.parcelaOtimizada)}
                                      </span>
                                    </div>

                                    <div
                                      className="py-3.5 flex items-center justify-between gap-3"
                                      style={quitacaoStats.trocoEmMaos > 0 ? { borderBottom: "1px solid #E2E8F0" } : undefined}
                                    >
                                      <span className="text-[15.5px] font-bold" style={{ color: "#1E293B" }}>
                                        Duração
                                      </span>
                                      <span className="text-[21px] font-black tabular-nums" style={{ color: "#0D6A1A" }}>
                                        {quitacaoStats.formatMesesValue(quitacaoStats.duracaoProposta)}
                                      </span>
                                    </div>

                                    {quitacaoStats.trocoEmMaos > 0 && (
                                      <div
                                        className="mt-2 rounded-xl px-4 py-3 flex items-center justify-between gap-3 w-full shrink-0"
                                        style={{
                                          backgroundColor: "#E5F4E6",
                                          border: "1px solid #C2E5C4"
                                        }}
                                      >
                                        <div className="flex items-center gap-2 shrink-0">
                                          <Coins className="w-5 h-5 shrink-0" style={{ color: "#157822" }} />
                                          <span className="text-[15.5px] font-bold whitespace-nowrap" style={{ color: "#0F2942" }}>
                                            Troco em mãos
                                          </span>
                                        </div>
                                        <span className="text-[21px] font-black tabular-nums whitespace-nowrap shrink-0" style={{ color: "#0D6A1A" }}>
                                          {formatBRL(quitacaoStats.trocoEmMaos)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* BLOCO 3 — PRINCIPAIS BENEFÍCIOS DA PROPOSTA (APENAS POSITIVOS) */}
                              <div
                                className="rounded-[18px] p-5 space-y-3.5"
                                style={{
                                  backgroundColor: "#FFFFFF",
                                  border: "1.5px solid #D9E2EC",
                                  boxShadow: "0 6px 18px rgba(15, 23, 42, 0.05)"
                                }}
                              >
                                <div className="flex items-center gap-2.5">
                                  <BarChart3 className="w-5 h-5" style={{ color: "#157822" }} />
                                  <span className="text-[20px] font-black tracking-tight" style={{ color: "#0B2239" }}>
                                    Principais Benefícios da Proposta
                                  </span>
                                </div>

                                <div
                                  className="rounded-2xl overflow-hidden grid"
                                  style={{
                                    backgroundColor: "#F0F7F1",
                                    border: "1px solid #D1E7D5",
                                    gridTemplateColumns: `repeat(${benefits.length}, minmax(0, 1fr))`
                                  }}
                                >
                                  {benefits.map((b, bIdx) => (
                                    <div
                                      key={b.key}
                                      className="px-5 py-4 flex flex-col justify-center items-center text-center"
                                      style={{
                                        borderRight: bIdx < benefits.length - 1 ? "1px solid #CDE3D1" : "none"
                                      }}
                                    >
                                      <div className="flex items-center justify-center gap-2 mb-1.5">
                                        {b.icon === "coins" && <Coins className="w-5 h-5 shrink-0" style={{ color: "#157822" }} />}
                                        {b.icon === "calendar" && <Calendar className="w-5 h-5 shrink-0" style={{ color: "#157822" }} />}
                                        {b.icon === "piggy" && <PiggyBank className="w-5 h-5 shrink-0" style={{ color: "#157822" }} />}
                                        <span className="text-[14px] font-bold" style={{ color: "#0B2239" }}>
                                          {b.label}
                                        </span>
                                      </div>
                                      <div
                                        className="text-[27px] font-black tracking-tight leading-tight tabular-nums"
                                        style={{ color: "#0D6A1A" }}
                                      >
                                        {b.value}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-center sm:justify-end">
                <button
                  type="button"
                  onClick={handleGerarImagemQuitacao}
                  disabled={!quitacaoStats.hasComparison || quitacaoStats.vantagensCount === 0 || isGeneratingQuitacaoImg}
                  className={cn(
                    "px-6 py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all",
                    !quitacaoStats.hasComparison || quitacaoStats.vantagensCount === 0
                      ? "bg-slate-200 text-slate-500 cursor-not-allowed shadow-none"
                      : "bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                  )}
                >
                  <Download className={cn("w-4 h-4", (!quitacaoStats.hasComparison || quitacaoStats.vantagensCount === 0) ? "text-slate-400" : "text-[#00D492]")} />
                  <span>
                    {isGeneratingQuitacaoImg ? "Gerando imagem..." : "Gerar imagem da proposta"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* SUMMARY MODAL */}
      {showSummaryModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-slate-200 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                <FileText className="w-5 h-5 text-[#00D492]" />
                <span>Resumo Completo da Simulação</span>
              </div>
              <button
                onClick={() => setShowSummaryModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="bg-slate-50 p-4 rounded-xl space-y-2">
                <p className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Premissas</p>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div>Parcela: <span className="font-bold">{formatBRL(activeResult.parcela)}</span></div>
                  <div>Coeficiente: <span className="font-bold">{coeficiente}</span></div>
                  <div>Valor Liberado: <span className="font-bold">{formatBRL(valorLiberado)}</span></div>
                  <div>IOF: <span className="font-bold">{iofPercent}%</span></div>
                  <div>Duração: <span className="font-bold">{activeResult.prazo} meses</span></div>
                  <div>Taxa: <span className="font-bold">{formatPercent(activeResult.taxa)}</span></div>
                </div>
              </div>

              <div className="bg-slate-900 text-white p-4 rounded-xl space-y-2">
                <p className="font-bold uppercase tracking-wider text-[10px] text-[#00D492]">Resultados Financeiros</p>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Contrato + IOF:</span>
                    <span className="font-bold">{formatBRL(contratoComIof)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Previsto:</span>
                    <span className="font-bold">{formatBRL(activeResult.totalAPagar)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total de Juros:</span>
                    <span className="font-bold">{formatBRL(activeResult.totalJuros)}</span>
                  </div>
                </div>
              </div>

              {resumoAmortizacao && (
                <div className="bg-[#00D492]/10 border border-[#00D492]/30 p-4 rounded-xl space-y-2 text-slate-800">
                  <p className="font-bold uppercase tracking-wider text-[10px] text-emerald-800">Resumo de Antecipação</p>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>Valor no Bolso do Cliente:</span>
                      <span className="font-bold">{formatBRL(valorBolso)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Valor p/ Antecipação:</span>
                      <span className="font-bold">{formatBRL(resumoAmortizacao.valorAntecipacao)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Quanto Antecipado:</span>
                      <span className="font-bold">{formatBRL(resumoAmortizacao.quantoAntecipado)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Parcelas Quitadas:</span>
                      <span className="font-bold">{resumoAmortizacao.parcelasQuitadas}</span>
                    </div>
                    <div className="flex justify-between text-slate-900 font-extrabold pt-1 border-t border-[#00D492]/30">
                      <span>Saldo para Portabilidade:</span>
                      <span className="text-emerald-700">{formatBRL(resumoAmortizacao.saldoParaPort)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* PORTABILIDADE SUMMARY IN MODAL */}
              {(activeTab === "port_liberacao" || activeTab === "amort_pos_port") && (
                <div className="bg-[#00D492]/10 border border-[#00D492]/30 p-4 rounded-xl space-y-2 text-slate-800">
                  <p className="font-bold uppercase tracking-wider text-[10px] text-emerald-800">
                    Proposta de Portabilidade
                  </p>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>Saldo Portado:</span>
                      <span className="font-bold">{formatBRL(saldoPort)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Nova Taxa / Prazo:</span>
                      <span className="font-bold">{formatPercent(novaTaxaDecimal, 2)} a.m. / {novoPrazo} meses</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Nova Parcela:</span>
                      <span className="font-bold text-slate-900">{formatBRL(pmtNova)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Economia Mensal:</span>
                      <span className="font-bold text-emerald-700">{formatBRL(economiaMensal)}/mês</span>
                    </div>
                    <div className="flex justify-between font-extrabold pt-1 border-t border-[#00D492]/30 text-slate-900">
                      <span>Economia Total:</span>
                      <span className="text-emerald-700">{formatBRL(economiaTotal)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSummaryModal(false)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PLANO DE AMORTIZAÇÃO (OPÇÃO DO PLANO + NOME DO CLIENTE + GERAR PDF) */}
      {showPlanModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-5">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <FileText className="w-5 h-5 text-[#00D492]" />
              <span>Plano de amortização</span>
            </div>

            {/* Selected Plan Summary Box */}
            {activeTab === "port_liberacao" || activeTab === "amort_pos_port" ? (
              <div className="bg-[#00D492]/15 border border-[#00D492]/40 rounded-xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-[#00D492]/20 text-emerald-800 flex items-center justify-center font-bold text-xs">
                    ✓
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {novoPrazo}x · Parcela {formatBRL(pmtNova)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600">
                      Taxa {formatPercent(novaTaxaDecimal, 2)} a.m.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowChangePlanModal(true)}
                  className="bg-white hover:bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm flex items-center gap-1 transition-all"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Alterar</span>
                </button>
              </div>
            ) : resumoAmortizacao ? (
              <div className="bg-[#00D492]/15 border border-[#00D492]/40 rounded-xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-[#00D492]/20 text-emerald-800 flex items-center justify-center font-bold text-xs">
                    ✓
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {resumoAmortizacao.remanescentes}x · Parcela {formatBRL(parcela)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600">
                      {resumoAmortizacao.parcelasQuitadas} parcelas quitadas · Cliente: {formatBRL(valorBolso)}
                    </p>
                  </div>
                </div>
              </div>
            ) : selectedPlanObj && (
              <div className="bg-[#00D492]/15 border border-[#00D492]/40 rounded-xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-[#00D492]/20 text-emerald-800 flex items-center justify-center font-bold text-xs">
                    ✓
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {selectedPlanObj.term}x · Parcela média {formatBRL(selectedPlanObj.parcelaMedia)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600">
                      Taxa {formatPercent(selectedPlanObj.taxa)} a.m.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowChangePlanModal(true)}
                  className="bg-white hover:bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm flex items-center gap-1 transition-all"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Alterar</span>
                </button>
              </div>
            )}

            {/* Input Nome do Cliente */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                NOME DO CLIENTE
              </label>
              <input
                type="text"
                value={clienteNome}
                onChange={(e) => setClienteNome(e.target.value)}
                placeholder="Nome do cliente"
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#00D492] shadow-sm"
              />
            </div>

            {/* Footer Actions */}
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowPlanModal(false)}
                className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition-all font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleGerarPDF}
                className="bg-[#00D492] hover:bg-[#00b87f] text-slate-900 font-bold text-xs px-4 py-2.5 rounded-xl transition-all shadow-sm flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4" />
                <span>Ver Plano</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ALTERAR PLANO (ESCOLHA O PRAZO DE AMORTIZAÇÃO) */}
      {showChangePlanModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-5">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <FileText className="w-5 h-5 text-[#00D492]" />
              <span>Plano de amortização</span>
            </div>

            <div className="space-y-3">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                ESCOLHA O PRAZO DE AMORTIZAÇÃO
              </label>

              <div className="grid grid-cols-3 gap-2.5">
                {planosAmortizacao.map((p) => {
                  const isSelected = selectedPlanTerm === p.term
                  return (
                    <button
                      key={p.term}
                      onClick={() => {
                        setSelectedPlanTerm(p.term)
                        if (activeTab === "port_liberacao" || activeTab === "amort_pos_port") {
                          setNovoPrazoInput(p.term.toString())
                        }
                        setShowChangePlanModal(false)
                      }}
                      className={cn(
                        "py-3 px-2 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5",
                        isSelected
                          ? "bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-[#00D492]"
                          : "bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      )}
                    >
                      <span className="text-base font-extrabold tracking-tight">
                        {p.term}x
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowChangePlanModal(false)}
                className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs px-4 py-2 rounded-xl transition-all font-semibold"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMPARATIVE MODAL (COMPARAR PLANOS DE AMORTIZAÇÃO) */}
      {showCompareModal && (
        <div
          className={cn(
            "fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center overflow-y-auto",
            !isEmbedded ? "pt-20 lg:pt-24 pb-4 px-4" : "p-4"
          )}
        >
          <div
            className={cn(
              "bg-white rounded-2xl w-full border border-slate-200 shadow-2xl my-auto flex flex-col",
              !isEmbedded ? "max-h-[calc(100vh-6rem)] lg:max-h-[calc(100vh-7rem)]" : "max-h-[90vh]",
              (compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor")
                ? "max-w-2xl p-4 sm:p-5 space-y-3"
                : "max-w-5xl p-6 space-y-6"
            )}
          >
            {/* Modal Header */}
            <div className={cn("flex items-center justify-between border-b border-slate-100", (compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor") ? "pb-3" : "pb-4")}>
              <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                <ArrowLeftRight className="w-5 h-5 text-[#00D492]" />
                <span>Comparativo de Planos de Amortização</span>
              </div>
              <button
                onClick={() => setShowCompareModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Plan selector chips */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="font-extrabold text-xs text-slate-700 uppercase tracking-wider">
                      Escolha o estilo 1, 2 ou 3 e selecione 2 ou 3 planos para comparar lado a lado:
                    </p>
                    {compareMode === "planos" && (
                      <div className="flex items-center gap-1.5">
                        {([1, 2, 3] as const).map((styleId) => {
                          const isActiveStyle = compareStyle === styleId
                          const styleDef = COMPARE_CARD_STYLES[styleId]
                          return (
                            <button
                              key={styleId}
                              type="button"
                              onClick={() => setCompareStyle(styleId)}
                              className={cn(
                                "px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                                isActiveStyle
                                  ? "bg-slate-900 text-[#00D492] border-slate-900 shadow-sm"
                                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                              )}
                            >
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: styleDef.swatch }}
                              />
                              <span>{styleDef.label}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {planosAmortizacao.map((p) => {
                    const isSelected = compareMode === "planos" && selectedCompareTerms.includes(p.term)
                    return (
                      <button
                        key={p.term}
                        type="button"
                        onClick={() => handleToggleCompareTerm(p.term)}
                        className={cn(
                          "px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                          isSelected
                            ? "bg-slate-900 text-[#00D492] border-slate-900 shadow-sm ring-1 ring-[#00D492]"
                            : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                        )}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-[#00D492]" />}
                        <span>{p.term}x</span>
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setCompareWarning(null)
                      setCompareMode(prev => prev === "comparativo_b" ? "planos" : "comparativo_b")
                    }}
                    className={cn(
                      "ml-auto px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                      compareMode === "comparativo_b"
                        ? "bg-slate-900 text-[#00D492] border-slate-900 shadow-sm ring-1 ring-[#00D492]"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    )}
                  >
                    {compareMode === "comparativo_b" && <CheckCircle2 className="w-3.5 h-3.5 text-[#00D492]" />}
                    <span>Comparativo B</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCompareWarning(null)
                      setCompareMode(prev => prev === "comparativo_b_supervisor" ? "planos" : "comparativo_b_supervisor")
                    }}
                    className={cn(
                      "px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                      compareMode === "comparativo_b_supervisor"
                        ? "bg-slate-900 text-[#00D492] border-slate-900 shadow-sm ring-1 ring-[#00D492]"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    )}
                  >
                    {compareMode === "comparativo_b_supervisor" && <CheckCircle2 className="w-3.5 h-3.5 text-[#00D492]" />}
                    <span>Comparativo B - Supervisor</span>
                  </button>
                </div>

                {compareWarning && compareMode === "planos" && (
                  <p className="text-xs font-bold text-amber-600 pt-1">
                    ⚠️ {compareWarning}
                  </p>
                )}
              </div>

              {(compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor") ? (
                (() => {
                  const situacaoAtualValorAprovado = valorLiberado * (1 - 0.2187)
                  const situacaoAtualTotalPagar = parcela * 96
                  const situacaoAtualJurosTotais = Math.max(0, situacaoAtualTotalPagar - situacaoAtualValorAprovado)

                  const roundCoefVerPlano = Math.round(coeficiente * 100000) / 100000
                  const isSpecialCoefVerPlano = roundCoefVerPlano >= 0.039 && roundCoefVerPlano <= 0.0455
                  const isSpecialTermVerPlano = isSpecialCoefVerPlano && (activeResult.prazo === 12 || activeResult.prazo === 24)
                  const rateForAmortVerPlano = isSpecialTermVerPlano ? 0.05 : taxaImplicita
                  const graceMonthsVerPlano = isSpecialTermVerPlano ? 3 : 0
                  const termForPlan = activeResult.prazo
                  const totalMesVerPlano = termForPlan < prazo
                    ? calculateDynamicAmortizationPlan(prazo, termForPlan, parcela, rateForAmortVerPlano, graceMonthsVerPlano)
                        .reduce((acc, row) => acc + Math.round(row.totalMes * 100) / 100, 0)
                    : (Math.round(parcela * 100) / 100) * termForPlan

                  const propostaAceitaTotalPagar = compareMode === "comparativo_b_supervisor"
                    ? totalMesVerPlano
                    : activeResult.totalAPagar

                  const { titularNome, titularCpf, titularMatricula, titularOrgao } = getComparativoTitularInfo({
                    clienteNome,
                    passedClientNome: passedClient?.nome,
                    passedClientCpf: passedClient?.cpf,
                    passedMatricula,
                    passedClientMatricula: (passedClient as any)?.matricula,
                    passedOrgao,
                    passedClientOrgao: passedClient?.orgao
                  })

                  return (
                    <div className="overflow-x-auto flex justify-center py-1">
                      <div
                        className="mx-auto overflow-hidden shrink-0 rounded-[25px]"
                        style={{
                          width: "468px",
                          height: comparativoBHeight > 0 ? `${Math.ceil(comparativoBHeight * 0.6)}px` : "auto"
                        }}
                      >
                        <div
                          style={{
                            width: "780px",
                            transform: "scale(0.6)",
                            transformOrigin: "top left"
                          }}
                        >
                          <div
                            ref={comparativoBRef}
                            className="w-[780px] shrink-0 px-5 py-[26px] rounded-[42px] overflow-hidden select-none"
                            style={{
                              background: "linear-gradient(180deg, #4D0303 0%, #8C0A0A 38%, #1C2E09 50%, #095C09 64%, #034505 100%)",
                              fontFamily: "Arial, Helvetica, sans-serif"
                            }}
                          >
                        {Boolean(isEmbedded) && (
                          <div
                            className="mb-4 rounded-full px-5 py-2.5 flex items-center justify-between gap-2 text-[13px] whitespace-nowrap"
                            style={{
                              backgroundColor: "#061932",
                              border: "1.5px solid #D4A94E",
                              color: "#FFFFFF"
                            }}
                          >
                            <span>
                              <span style={{ color: "#CBD5E1", fontWeight: 500 }}>Titular: </span>
                              <strong style={{ color: "#FFFFFF", fontWeight: 800 }}>{titularNome}</strong>
                            </span>
                            <span style={{ color: "#D4A94E" }}>|</span>
                            <span>
                              <span style={{ color: "#CBD5E1", fontWeight: 500 }}>CPF: </span>
                              <strong style={{ color: "#FFFFFF", fontWeight: 800 }}>{titularCpf}</strong>
                            </span>
                            <span style={{ color: "#D4A94E" }}>|</span>
                            <span>
                              <span style={{ color: "#CBD5E1", fontWeight: 500 }}>Matrícula: </span>
                              <strong style={{ color: "#FFFFFF", fontWeight: 800 }}>{titularMatricula}</strong>
                            </span>
                            <span style={{ color: "#D4A94E" }}>|</span>
                            <span>
                              <span style={{ color: "#CBD5E1", fontWeight: 500 }}>Órgão: </span>
                              <strong style={{ color: "#FFFFFF", fontWeight: 800 }}>{titularOrgao}</strong>
                            </span>
                          </div>
                        )}

                        {/* BLOCO VERMELHO: SITUAÇÃO ATUAL */}
                        <div
                          className="rounded-[22px] overflow-hidden"
                          style={{
                            border: "1.5px solid rgba(255,255,255,0.45)",
                            boxShadow: "0 16px 32px rgba(0,0,0,0.35)"
                          }}
                        >
                          <div
                            className="relative overflow-hidden px-6 pt-4 pb-8 flex items-center gap-3.5"
                            style={{
                              background: "linear-gradient(100deg, #8B0000 0%, #B80000 58%, #E60000 100%)"
                            }}
                          >
                            <div
                              className="pointer-events-none absolute -right-10 -top-10 w-64 h-40 rounded-full"
                              style={{ backgroundColor: "rgba(255, 25, 25, 0.55)" }}
                            />
                            <div
                              className="relative z-10 w-[5px] h-11 rounded-full shrink-0"
                              style={{ backgroundColor: "#FF3B1D" }}
                            />
                            <div className="relative z-10">
                              <div className="text-[25px] font-black leading-tight tracking-tight" style={{ color: "#FFFFFF" }}>
                                Situação Atual
                              </div>
                              <div className="text-[18px] font-medium leading-snug" style={{ color: "rgba(255,255,255,0.94)" }}>
                                Condição do contrato hoje
                              </div>
                            </div>
                          </div>

                          <div
                            className="relative z-10 rounded-t-[20px] -mt-4 px-6 py-1.5"
                            style={{ backgroundColor: "#FBF9F9" }}
                          >
                            <div
                              className="py-3 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div>
                                <div className="text-[23px] font-extrabold leading-tight" style={{ color: "#0F172A" }}>
                                  Valor pré-aprovado
                                </div>
                                <div className="text-[19px] font-semibold mt-0.5" style={{ color: "#1E293B" }}>
                                  Valor médio em 16 instituições
                                </div>
                              </div>
                              <div className="flex items-center gap-4 shrink-0">
                                <div className="w-[2px] h-9" style={{ backgroundColor: "#EF4444" }} />
                                <div
                                  className="w-[285px] rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                  style={{ backgroundColor: "#FADADD", color: "#7F0909" }}
                                >
                                  {formatBRL(situacaoAtualValorAprovado)}
                                </div>
                              </div>
                            </div>

                            <div
                              className="py-2.5 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Total a pagar
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                style={{ backgroundColor: "#FADADD", color: "#7F0909" }}
                              >
                                {formatBRL(situacaoAtualTotalPagar)}
                              </div>
                            </div>

                            <div
                              className="py-2.5 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Juros total
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                style={{ backgroundColor: "#FADADD", color: "#4C0505" }}
                              >
                                {formatBRL(situacaoAtualJurosTotais)}
                              </div>
                            </div>

                            <div className="py-2.5 flex items-center justify-between gap-4">
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Prazo do contrato
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-1.5 px-4 text-center leading-tight"
                                style={{ backgroundColor: "#FADADD", color: "#7F0909" }}
                              >
                                <div className="text-[27px] font-black">8 anos</div>
                                <div className="text-[15px] font-semibold">(96 meses)</div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* BLOCO VERDE: PROPOSTA ACEITA */}
                        <div
                          className="mt-4 rounded-[22px] overflow-hidden"
                          style={{
                            border: "1.5px solid rgba(255,255,255,0.45)",
                            boxShadow: "0 16px 32px rgba(0,0,0,0.35)"
                          }}
                        >
                          <div
                            className="relative overflow-hidden px-6 pt-4 pb-8 flex items-center gap-3.5"
                            style={{
                              background: "linear-gradient(100deg, #075E07 0%, #0E8F0E 58%, #37C80A 100%)"
                            }}
                          >
                            <div
                              className="pointer-events-none absolute -right-10 -top-10 w-64 h-40 rounded-full"
                              style={{ backgroundColor: "rgba(116, 230, 0, 0.55)" }}
                            />
                            <div
                              className="relative z-10 w-[5px] h-11 rounded-full shrink-0"
                              style={{ backgroundColor: "#7CFC00" }}
                            />
                            <div className="relative z-10">
                              <div className="text-[25px] font-black leading-tight tracking-tight" style={{ color: "#FFFFFF" }}>
                                Proposta Aceita
                              </div>
                              <div className="text-[18px] font-medium leading-snug" style={{ color: "rgba(255,255,255,0.94)" }}>
                                Aprovação com condições especiais
                              </div>
                            </div>
                          </div>

                          <div
                            className="relative z-10 rounded-t-[20px] -mt-4 px-6 py-1.5"
                            style={{ backgroundColor: "#FBF9F9" }}
                          >
                            <div
                              className="py-2.5 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Valor total aprovado
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                style={{ backgroundColor: "#CCF2AF", color: "#0F172A" }}
                              >
                                {formatBRL(valorLiberado)}
                              </div>
                            </div>

                            <div
                              className="py-2.5 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div className="text-[24px] font-medium" style={{ color: "#0F172A" }}>
                                Total a pagar
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-bold tracking-tight"
                                style={{ backgroundColor: "#CCF2AF", color: "#0F172A" }}
                              >
                                {formatBRL(propostaAceitaTotalPagar)}
                              </div>
                            </div>

                            <div
                              className="py-2.5 flex items-center justify-between gap-4"
                              style={{ borderBottom: "1px solid #CBD5E1" }}
                            >
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Taxa real que você vai pagar
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                style={{ backgroundColor: "#CCF2AF", color: "#0F172A" }}
                              >
                                {formatPercent(activeResult.taxa, 2)} a.m.
                              </div>
                            </div>

                            <div className="py-2.5 flex items-center justify-between gap-4">
                              <div className="text-[24px] font-extrabold" style={{ color: "#0F172A" }}>
                                Duração
                              </div>
                              <div
                                className="w-[285px] shrink-0 rounded-[12px] py-2 px-4 text-center text-[27px] font-black tracking-tight"
                                style={{ backgroundColor: "#CCF2AF", color: "#0F172A" }}
                              >
                                {activeResult.prazo} meses
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                  )
                })()
              ) : (
              /* Cards Comparison Grid */
              <div className="space-y-4">
                {Boolean(isEmbedded) && (() => {
                  const { titularNome, titularCpf, titularMatricula, titularOrgao } = getComparativoTitularInfo({
                    clienteNome,
                    passedClientNome: passedClient?.nome,
                    passedClientCpf: passedClient?.cpf,
                    passedMatricula,
                    passedClientMatricula: (passedClient as any)?.matricula,
                    passedOrgao,
                    passedClientOrgao: passedClient?.orgao
                  })
                  return (
                    <div
                      className="px-1 mt-8 mb-[22px] flex flex-wrap items-center justify-start gap-x-3 gap-y-1 text-sm sm:text-[15px]"
                      style={{ color: "rgba(0, 0, 0, 0.8)" }}
                    >
                      <span>
                        <span style={{ fontWeight: 600 }}>Titular: </span>
                        <strong style={{ fontWeight: 800 }}>{titularNome}</strong>
                      </span>
                      <span className="hidden sm:inline" style={{ opacity: 0.4 }}>|</span>
                      <span>
                        <span style={{ fontWeight: 600 }}>CPF: </span>
                        <strong style={{ fontWeight: 800 }}>{titularCpf}</strong>
                      </span>
                      <span className="hidden sm:inline" style={{ opacity: 0.4 }}>|</span>
                      <span>
                        <span style={{ fontWeight: 600 }}>Matrícula: </span>
                        <strong style={{ fontWeight: 800 }}>{titularMatricula}</strong>
                      </span>
                      <span className="hidden sm:inline" style={{ opacity: 0.4 }}>|</span>
                      <span>
                        <span style={{ fontWeight: 600 }}>Órgão: </span>
                        <strong style={{ fontWeight: 800 }}>{titularOrgao}</strong>
                      </span>
                    </div>
                  )
                })()}
                <div
                  className={cn(
                    "grid gap-4",
                    selectedCompareTerms.length === 2 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-3"
                  )}
                >
                {(() => {
                  const selectedPlanObjs = selectedCompareTerms
                    .map((term) => planosAmortizacao.find((p) => p.term === term))
                    .filter(Boolean) as Array<(typeof planosAmortizacao)[0]>

                  return selectedPlanObjs.map((plan, idx) => {
                    const s = getCompareCardTheme(compareStyle, plan.term, idx, selectedPlanObjs)
                    const economiaTotal = totalAPagar > plan.totalPagar ? totalAPagar - plan.totalPagar : 0

                    if (compareStyle === 3) {
                      const interFont = "var(--font-inter), 'Inter', sans-serif"
                      return (
                        <div
                          key={`${compareStyle}-${plan.term}`}
                          className="rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between min-h-[275px]"
                          style={{
                            backgroundColor: s.cardBg,
                            borderTop: `1.5px solid ${s.cardBorder}`,
                            borderRight: `1.5px solid ${s.cardBorder}`,
                            borderBottom: `1.5px solid ${s.cardBorder}`,
                            borderLeft: `1.5px solid ${s.cardBorder}`,
                            fontFamily: interFont
                          }}
                        >
                          <div className="flex flex-row flex-1">
                            {/* Vertical Left Header */}
                            <div
                              className="w-[90px] shrink-0 px-2.5 py-10 flex flex-col justify-center items-center text-center"
                              style={{ background: s.headerBg }}
                            >
                              <span
                                className="text-[30px] font-bold tracking-tight leading-none block tabular-nums"
                                style={{ color: s.headerTitleColor, fontFamily: interFont }}
                              >
                                {plan.term}
                              </span>
                              <span
                                className="text-xs font-bold uppercase tracking-widest mt-1.5 block"
                                style={{ color: s.headerTitleColor, fontFamily: interFont }}
                              >
                                Meses
                              </span>
                              {Number(plan.term) !== Number(prazo) && (
                                <span
                                  className="text-[9.5px] font-medium leading-tight mt-2.5 block"
                                  style={{ color: s.headerSubColor, fontFamily: interFont }}
                                >
                                  Plano de Amortização
                                </span>
                              )}
                            </div>

                            {/* Metrics List on the right */}
                            <div className="flex-1 px-4 py-10 flex flex-col justify-center space-y-3 text-[13px] min-w-0">
                              <div
                                className="flex justify-between items-center gap-2 pb-3"
                                style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                              >
                                <span className="font-medium" style={{ color: s.labelColor, fontFamily: interFont }}>
                                  Desconto Médio
                                </span>
                                <span
                                  className="text-[14px] font-semibold shrink-0 tabular-nums"
                                  style={{ color: s.valueColor, fontFamily: interFont }}
                                >
                                  {formatBRL(plan.parcelaMedia)}
                                </span>
                              </div>
                              <div
                                className="flex justify-between items-center gap-2 pb-3"
                                style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                              >
                                <span className="font-medium" style={{ color: s.labelColor, fontFamily: interFont }}>
                                  Taxa Real
                                </span>
                                <span
                                  className="text-[14px] font-semibold shrink-0 tabular-nums"
                                  style={{ color: s.valueColor, fontFamily: interFont }}
                                >
                                  {formatPercent(plan.taxa, 2)}
                                </span>
                              </div>
                              <div
                                className={cn("flex justify-between items-center gap-2", economiaTotal > 0 ? "pb-3" : "")}
                                style={economiaTotal > 0 ? { borderBottom: `1px solid ${s.dividerColor}` } : undefined}
                              >
                                <span className="font-medium" style={{ color: s.labelColor, fontFamily: interFont }}>
                                  Total Previsto
                                </span>
                                <span
                                  className="text-[14px] font-semibold shrink-0 tabular-nums"
                                  style={{ color: s.valueColor, fontFamily: interFont }}
                                >
                                  {formatBRL(plan.totalPagar)}
                                </span>
                              </div>
                              {economiaTotal > 0 && (
                                <div className="flex justify-between items-center gap-2 pt-0.5">
                                  <span className="font-medium" style={{ color: s.economyLabelColor, fontFamily: interFont }}>
                                    Economia Total
                                  </span>
                                  <span
                                    className="text-[14px] font-semibold shrink-0 tabular-nums"
                                    style={{ color: s.economyValueColor, fontFamily: interFont }}
                                  >
                                    {formatBRL(economiaTotal)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Valor Aprovado at the bottom of the card */}
                          <div
                            className="-mt-px px-4 pt-[21px] pb-5 flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: s.footerBg || s.economyBg,
                              borderTop: s.footerBorderTop || "none"
                            }}
                          >
                            <span
                              className="text-xs font-bold uppercase tracking-wider"
                              style={{ color: s.footerLabelColor || s.economyLabelColor, fontFamily: interFont }}
                            >
                              Valor Aprovado
                            </span>
                            <span
                              className="text-[19px] font-extrabold tabular-nums"
                              style={{ color: s.footerValueColor || s.releasedValueColor, fontFamily: interFont }}
                            >
                              {formatBRL(valorLiberado)}
                            </span>
                          </div>
                        </div>
                      )
                    }

                    if (compareStyle === 2) {
                      const figtreeFont = "var(--font-figtree), 'Figtree', sans-serif"
                      return (
                        <div
                          key={`${compareStyle}-${plan.term}`}
                          className="rounded-2xl overflow-hidden flex flex-col justify-between shadow-[0_4px_14px_rgba(15,23,42,0.06)]"
                          style={{
                            backgroundColor: s.cardBg,
                            borderTop: `1px solid ${s.cardBorder}`,
                            borderRight: `1px solid ${s.cardBorder}`,
                            borderBottom: `1px solid ${s.cardBorder}`,
                            borderLeft: `1px solid ${s.cardBorder}`,
                            fontFamily: figtreeFont
                          }}
                        >
                          <div>
                            {/* Warm Orange Gradient Bank Header */}
                            <div
                              className="relative overflow-hidden px-5 py-4 text-left min-h-[80px] flex flex-col justify-center"
                              style={{
                                background: s.headerBg,
                                borderBottom: s.headerBorderBottom
                              }}
                            >
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -right-6 -bottom-10 w-[135px] h-[105px] rounded-full"
                                style={{
                                  background:
                                    "radial-gradient(circle at 35% 35%, rgba(255, 226, 150, 0.34) 0%, rgba(255, 185, 70, 0.14) 55%, rgba(255, 160, 0, 0) 75%)"
                                }}
                              />
                              <span
                                className="relative z-10 text-[28px] font-black tracking-[-0.025em] leading-[1.1] tabular-nums block"
                                style={{ color: s.headerTitleColor, fontFamily: figtreeFont }}
                              >
                                {plan.term} Meses
                              </span>
                              {idx < 2 && Number(plan.term) !== Number(prazo) && (
                                <span
                                  className="relative z-10 text-[11px] font-semibold mt-1 block"
                                  style={{ color: s.headerSubColor, fontFamily: figtreeFont }}
                                >
                                  Plano de Amortização
                                </span>
                              )}
                            </div>

                            {/* Highlighted Hero Value with inset divider */}
                            <div className="px-5 pt-4">
                              <div
                                className="pb-3.5"
                                style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                              >
                                <span
                                  className="text-[12.5px] font-bold uppercase tracking-[0.02em] block"
                                  style={{ color: s.labelColor, fontFamily: figtreeFont }}
                                >
                                  Valor Liberado
                                </span>
                                <span
                                  className="text-[29px] font-black tracking-[-0.03em] leading-[1.1] tabular-nums mt-1 block"
                                  style={{
                                    color: s.releasedValueColor,
                                    fontFamily: figtreeFont
                                  }}
                                >
                                  {formatBRL(valorLiberado)}
                                </span>
                              </div>
                            </div>

                            {/* Clean Bank Breakdown */}
                            <div className="px-5 py-3.5 space-y-2.5" style={{ fontFamily: figtreeFont }}>
                              <div
                                className="flex justify-between items-center pb-2.5"
                                style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                              >
                                <span className="text-[14px] font-medium" style={{ color: s.labelColor }}>
                                  Parcela Média
                                </span>
                                <span className="text-[14.5px] font-extrabold tabular-nums" style={{ color: s.valueColor }}>
                                  {formatBRL(plan.parcelaMedia)}
                                </span>
                              </div>
                              <div
                                className="flex justify-between items-center pb-2.5"
                                style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                              >
                                <span className="text-[14px] font-medium" style={{ color: s.labelColor }}>
                                  Taxa Mês
                                </span>
                                <span className="text-[14.5px] font-extrabold tabular-nums" style={{ color: s.valueColor }}>
                                  {formatPercent(plan.taxa, 2)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-[14px] font-medium" style={{ color: s.labelColor }}>
                                  Total Previsto
                                </span>
                                <span className="text-[14.5px] font-extrabold tabular-nums" style={{ color: s.valueColor }}>
                                  {formatBRL(plan.totalPagar)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Economy Strip */}
                          {economiaTotal > 0 && (
                            <div className="px-5 pb-4 pt-1">
                              <div
                                className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                                style={{
                                  backgroundColor: s.economyBg
                                }}
                              >
                                <span
                                  className="text-[11px] font-extrabold uppercase tracking-[0.01em] shrink-0"
                                  style={{ color: s.economyLabelColor, fontFamily: figtreeFont }}
                                >
                                  Economia no Total
                                </span>
                                <span
                                  className="text-[18px] font-black tracking-[-0.02em] tabular-nums border-l border-[#F4D1AC] pl-2.5"
                                  style={{ color: s.economyValueColor, fontFamily: figtreeFont }}
                                >
                                  {formatBRL(economiaTotal)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    }

                    return (
                      <div
                        key={`${compareStyle}-${plan.term}`}
                        className="rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between"
                        style={{
                          backgroundColor: s.cardBg,
                          borderTop: s.cardTopAccent || `2px solid ${s.cardBorder}`,
                          borderRight: `2px solid ${s.cardBorder}`,
                          borderBottom: `2px solid ${s.cardBorder}`,
                          borderLeft: `2px solid ${s.cardBorder}`
                        }}
                      >
                        <div>
                          {/* Plan Header */}
                          <div
                            className="p-4 text-center space-y-0.5 min-h-[72px] flex flex-col justify-center items-center"
                            style={{
                              background: s.headerBg,
                              borderBottom: s.headerBorderBottom
                            }}
                          >
                            <span
                              className="text-2xl font-black tracking-tight block"
                              style={{ color: s.headerTitleColor }}
                            >
                              {plan.term} Meses
                            </span>
                            {Number(plan.term) !== Number(prazo) && (
                              <span
                                className="text-[10px] font-semibold tracking-wider block"
                                style={{ color: s.headerSubColor }}
                              >
                                Plano de Amortização
                              </span>
                            )}
                          </div>

                          {/* Metrics List */}
                          <div className="p-4 space-y-2.5 text-xs">
                            <div
                              className="flex justify-between items-center pt-1 pb-2.5"
                              style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                            >
                              <span className="font-semibold" style={{ color: s.labelColor }}>
                                Valor Liberado
                              </span>
                              <span className="font-extrabold text-base" style={{ color: s.releasedValueColor }}>{formatBRL(valorLiberado)}</span>
                            </div>
                            <div
                              className="flex justify-between items-center pb-2.5"
                              style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                            >
                              <span className="font-semibold" style={{ color: s.labelColor }}>
                                Parcela Média
                              </span>
                              <span className="font-extrabold" style={{ color: s.valueColor }}>{formatBRL(plan.parcelaMedia)}</span>
                            </div>
                            <div
                              className="flex justify-between items-center pb-2.5"
                              style={{ borderBottom: `1px solid ${s.dividerColor}` }}
                            >
                              <span className="font-semibold" style={{ color: s.labelColor }}>
                                Taxa Mês
                              </span>
                              <span className="font-extrabold" style={{ color: s.valueColor }}>{formatPercent(plan.taxa, 2)}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="font-semibold" style={{ color: s.labelColor }}>Total Previsto</span>
                              <span className="font-extrabold" style={{ color: s.valueColor }}>{formatBRL(plan.totalPagar)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Economy Callout */}
                        {economiaTotal > 0 && (
                          <div className="p-4 pt-0">
                            <div
                              className="rounded-xl p-3 text-center space-y-0.5"
                              style={{
                                backgroundColor: s.economyBg,
                                border: `1px solid ${s.economyBorder}`
                              }}
                            >
                              <p
                                className="text-[10px] font-extrabold uppercase tracking-wider"
                                style={{ color: s.economyLabelColor }}
                              >
                                Economia no Total
                              </p>
                              <p
                                className="text-base font-black"
                                style={{ color: s.economyValueColor }}
                              >
                                {formatBRL(economiaTotal)}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })
                })()}
                </div>
              </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                className="w-full sm:w-auto bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs px-5 py-3 rounded-xl transition-all cursor-pointer"
              >
                Fechar
              </button>

              {(compareMode === "comparativo_b" || compareMode === "comparativo_b_supervisor") ? (
                <button
                  type="button"
                  onClick={handleGerarComparativoB}
                  disabled={isGeneratingComparativoB}
                  className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs px-6 py-3 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 border border-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-[#00D492]" />
                  <span>
                    {isGeneratingComparativoB
                      ? "Gerando imagem..."
                      : compareMode === "comparativo_b_supervisor"
                        ? "Gerar Comparativo B - Supervisor"
                        : "Gerar Comparativo B"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGerarPDFComparativo}
                  disabled={selectedCompareTerms.length < 2}
                  className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs px-6 py-3 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 border border-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <Printer className="w-4 h-4 text-[#00D492]" />
                  <span>Gerar PDF Comparativo (Paisagem)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
