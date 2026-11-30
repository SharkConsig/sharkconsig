/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useRouter, useParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/context/auth-context"
import { Header } from "@/components/layout/header"
import { cn, withRetry } from "@/lib/utils"
import { 
  Loader2, 
  ChevronRight, 
  LogOut, 
  CheckCircle2, 
  MessageCircle,
  Eye,
  EyeOff
} from "lucide-react"
import { motion, AnimatePresence } from "motion/react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select"
import { toast } from "sonner"
import { translateOrgao, ORGAOS_MAPPING } from "@/lib/orgaos-mapping"
import { getContractTypeInfo, CONTRATOS_TIPO_MAPPING } from "@/lib/contratos-mapping"

// --- Helper Functions ---
const parseSafeNumber = (val: string | undefined | null) => {
  if (!val) return null;
  let clean = val.replace(/[R$\s]/g, "");
  
  if (clean.includes(",") && clean.includes(".")) {
    clean = clean.replace(/\./g, "").replace(",", ".");
  } else if (clean.includes(",")) {
    clean = clean.replace(",", ".");
  } else if (clean.includes(".")) {
    const parts = clean.split(".");
    if (parts[parts.length - 1].length === 3) {
      clean = clean.replace(/\./g, "");
    }
  }
  
  const num = parseFloat(clean);
  return isNaN(num) ? null : num;
};

const applyCampaignFilters = (query: any, filters: CampaignFilters) => {
  if (filters.orgaos && filters.orgaos.length > 0) {
    const codeFilters = Object.entries(ORGAOS_MAPPING)
      .filter(([, name]) => filters.orgaos?.includes(name))
      .map(([code]) => code);
    const combinedOrgaos = Array.from(new Set([...filters.orgaos, ...codeFilters]));
    if (combinedOrgaos.length > 0) query = query.in('orgao', combinedOrgaos);
  }
  
  if (filters.situacoes && filters.situacoes.length > 0) query = query.in('situacao_funcional', filters.situacoes)
  if (filters.regimes && filters.regimes.length > 0) query = query.in('regime_juridico', filters.regimes)
  if (filters.ufs && filters.ufs.length > 0) query = query.in('uf', filters.ufs)

  if (filters.idadeMin) {
    const d = new Date()
    d.setFullYear(d.getFullYear() - parseInt(filters.idadeMin))
    query = query.lte('data_nascimento', d.toISOString().split('T')[0])
  }
  if (filters.idadeMax) {
    const d = new Date()
    d.setFullYear(d.getFullYear() - parseInt(filters.idadeMax) - 1)
    d.setDate(d.getDate() + 1)
    query = query.gte('data_nascimento', d.toISOString().split('T')[0])
  }
  
  const mMin = parseSafeNumber(filters.margemMin)
  const mMax = parseSafeNumber(filters.margemMax)
  if (mMin !== null || mMax !== null) {
    query = query.not('margem_35', 'is', null);
    if (mMin !== null && mMax !== null) query = query.gte('margem_35', mMin).lte('margem_35', mMax);
    else if (mMin !== null) query = query.gte('margem_35', mMin);
    else if (mMax !== null) query = query.lte('margem_35', mMax);
  }

  const sMin = parseSafeNumber(filters.saldoMin)
  if (sMin !== null) query = query.not('saldo_70', 'is', null).gte('saldo_70', sMin);
  
  const cMMin = parseSafeNumber(filters.cardMargemMin)
  if (cMMin !== null) query = query.not('liquida_5', 'is', null).gte('liquida_5', cMMin)
  
  const cBMin = parseSafeNumber(filters.cardBeneficioMin)
  if (cBMin !== null) query = query.not('beneficio_liquida_5', 'is', null).gte('beneficio_liquida_5', cBMin)

  if (filters.loanBanks && filters.loanBanks.length > 0) query = query.in('banco', filters.loanBanks)
  
  const hasCardTypeFilter = filters.cardTypes && filters.cardTypes.length > 0 && !filters.cardTypes.includes('__ACTIVE__') || (filters.cardTypes && filters.cardTypes.length > 1);
  const hasCardBankFilter = filters.cardBanks && filters.cardBanks.length > 0;

  if (hasCardTypeFilter || hasCardBankFilter) {
    const cleanCardTypes = filters.cardTypes?.filter(t => t !== '__ACTIVE__') || [];
    const cardQueryCodes = Object.entries(CONTRATOS_TIPO_MAPPING)
      .filter(([, info]) => {
        const matchesType = cleanCardTypes.length === 0 || cleanCardTypes.includes(info.label);
        const matchesBank = !hasCardBankFilter || (info.bank && filters.cardBanks?.includes(info.bank));
        return matchesType && matchesBank;
      })
      .map(([code]) => code);
    
    if (cardQueryCodes.length > 0) {
      query = query.in('tipo_prefix', cardQueryCodes);
    } else if (hasCardTypeFilter && hasCardBankFilter) {
      query = query.eq('tipo', '999999999_FORCE_EMPTY');
    }
  }

  const pMin = filters.loanPrazoMin ? parseInt(filters.loanPrazoMin) : NaN;
  const pMax = filters.loanPrazoMax ? parseInt(filters.loanPrazoMax) : NaN;
  if (!isNaN(pMin)) query = query.gte('prazo', pMin)
  if (!isNaN(pMax)) query = query.lte('prazo', pMax)

  return query;
};

// --- Interfaces ---
interface CampaignFilters {
  convenio?: string;
  orgaos?: string[];
  situacoes?: string[];
  regimes?: string[];
  ufs?: string[];
  margemMin?: string;
  margemMax?: string;
  saldoMin?: string;
  saldoMax?: string;
  cardMargemMin?: string;
  cardBeneficioMin?: string;
  loanBanks?: string[];
  loanPrazoMin?: string;
  loanPrazoMax?: string;
  cardBanks?: string[];
  cardTypes?: string[];
  idadeMin?: string;
  idadeMax?: string;
  distribuicao?: string[];
  corretores_selecionados?: string[];
}

interface Contract {
  id?: string;
  tipo: string;
  banco: string;
  orgao: string | null;
  numero_do_contrato: string;
  parcela: number;
  prazo: number;
}

interface Instituidor {
  id: string;
  nome: string | null;
  saldo_70?: number;
  margem_35?: number;
  bruta_5?: number;
  utilizada_5?: number;
  liquida_5?: number;
  beneficio_bruta_5?: number;
  beneficio_utilizada_5?: number;
  beneficio_liquida_5?: number;
  itens_credito?: Contract[];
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
  matricula?: string;
  vinculo?: string;
  margem_disponivel_emprestimo?: number;
  margem_cartao_consignado?: number;
  margem_cartao_beneficio?: number;
}

interface ClientData {
  id: string;
  nome: string | null;
  cpf: string;
  data_nascimento: string | null;
  telefone_1: string | null;
  telefone_2: string | null;
  telefone_3: string | null;
}

interface Campaign {
  id: string;
  nome: string;
  filtros: CampaignFilters;
}

// --- Components ---

function InfoCard({ label, value, color = "default" }: { label: string; value: string | number | null; color?: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</p>
      <p className={cn("text-[13px] font-bold uppercase", color === "default" ? "text-slate-900" : "")}>{value || "NÃO INFORMADO"}</p>
    </div>
  )
}

function MarginCard({ label, value, status, type = "neutral", className }: { label: string; value: string; status?: string; type: 'neutral' | 'success' | 'danger' | 'warning'; className?: string }) {
  const colors = {
    neutral: "bg-slate-300/60 border-slate-400/40 text-slate-900 status-slate-400",
    success: "bg-emerald-100/50 border-emerald-200 text-emerald-700 status-emerald-600",
    danger: "bg-red-100/50 border-red-200 text-red-700 status-red-600",
    warning: "bg-orange-100/50 border-orange-200 text-orange-700 status-orange-400"
  }
  
  const selectedColor = colors[type]
  const statusColor = selectedColor.split('status-')[1]

  return (
    <div className={cn("p-3.5 border rounded-xl space-y-0.5 flex flex-col justify-between min-h-[82px]", selectedColor.split(' status-')[0], className)}>
      <div>
        <p className={cn("text-[9px] font-bold uppercase tracking-widest opacity-60")}>{label}</p>
        <p className="text-[17px] font-bold tracking-tight">{value}</p>
      </div>
      {status && (
        <div className="flex items-center gap-1.5">
          <div className={cn("w-1.5 h-1.5 rounded-full", `bg-${statusColor}`)}></div>
          <span className={cn("text-[8px] font-bold uppercase tracking-widest", `text-${statusColor}`)}>{status}</span>
        </div>
      )}
    </div>
  )
}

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
  const saldo = p * ((1 - Math.pow(1 + i, -n)) / i);

  const info = getContractTypeInfo(loan.tipo);
  const displayedBank = info.bank || loan.banco;

  return (
    <tr className="group bg-blue-50/30 hover:bg-blue-50/50 transition-colors">
      <td className="py-3 pl-4 text-[11px] font-bold text-slate-700 rounded-l-xl border-y border-l border-blue-100">{displayedBank}</td>
      <td className="py-3 text-[11px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.orgao || "-"}</td>
      <td className="py-3 text-[11px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.contrato}</td>
      <td className="py-3 text-[11px] font-bold text-slate-900 text-center border-y border-blue-100">
        {loan.parcela.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </td>
      <td className="py-3 text-[11px] font-bold text-slate-900 text-center border-y border-blue-100">{loan.prazo}</td>
      <td className="py-3 text-center border-y border-blue-100">
        <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-0.5 shadow-sm">
          <input 
            type="number" 
            value={taxa}
            onChange={(e) => setTaxa(Number(e.target.value))}
            className="w-12 bg-transparent text-[11px] font-bold text-slate-900 focus:outline-none text-right pr-1"
            step="0.01"
          />
          <span className="text-[10px] font-bold text-slate-400">%</span>
        </div>
      </td>
      <td className="py-3 pr-4 text-[11px] font-bold text-slate-900 text-right rounded-r-xl border-y border-r border-blue-100">
        {saldo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </td>
    </tr>
  );
}

// --- Main Page ---

export default function CampanhaAtendimentoPage() {
  const params = useParams()
  const router = useRouter()
  const { user, perfil } = useAuth()
  const userId = user?.id
  
  const campaignId = params.id as string
  
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [currentLead, setCurrentLead] = useState<ClientData | null>(null)
  const [registrations, setRegistrations] = useState<Registration[]>([])
  const [activeRegIndex, setActiveRegIndex] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [activeTable, setActiveTable] = useState<string>('base_consulta_siape')
  
  // Tabulation
  const [tabulacao, setTabulacao] = useState<string>("")
  const [showSensitiveData, setShowSensitiveData] = useState(false)
  
  // Stats
  const [completedCount, setCompletedCount] = useState(0)
  
  const hasRegisteredSession = useRef(false)
  const hasRegisteredExit = useRef(false)
  const locallyTabulatedCpfs = useRef<Set<string>>(new Set())
  const cachedMembersRef = useRef<{ campaignId: string; members: { cliente_cpf: string | null; convenio?: string | null }[] } | null>(null)

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!userId || !campaignId) return;
      const sessionKey = `active_session_${campaignId}_${userId}`;
      if (hasRegisteredSession.current && !hasRegisteredExit.current) {
        hasRegisteredExit.current = true;
        try {
          sessionStorage.removeItem(sessionKey);
        } catch {}

        // Fire both updates as quickly as possible
        supabase.from('campanha_atendimentos').insert({
          campanha_id: campaignId,
          corretor_id: userId,
          cliente_cpf: '00000000000',
          tabulacao: 'SAIU'
        }).then(() => {
          supabase.from('campanhas').select('filtros').eq('id', campaignId).maybeSingle().then(({ data: latestCamp }) => {
            if (latestCamp) {
              const currentSessoes = latestCamp.filtros?.sessoes_corretores || {};
              const nowIso = new Date().toISOString();
              const updatedFiltros = {
                ...(latestCamp.filtros || {}),
                sessoes_corretores: {
                  ...currentSessoes,
                  [userId]: {
                    ...(currentSessoes[userId] || {}),
                    saiu: nowIso
                  }
                }
              };
              supabase.from('campanhas').update({ filtros: updatedFiltros }).eq('id', campaignId).then(() => {});
            }
          });
        });
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);

      const sessionKey = `active_session_${campaignId}_${userId}`;
      const isLeavingPage = typeof window !== 'undefined' && !window.location.pathname.includes(`/campanhas/atendimento/${campaignId}`);

      // On component unmount, ONLY log out if they are actually leaving the campaign page URL structure (stops spurious updates on Next clients/agreement switches)
      if (userId && campaignId && hasRegisteredSession.current && !hasRegisteredExit.current && isLeavingPage) {
        hasRegisteredExit.current = true;
        try {
          sessionStorage.removeItem(sessionKey);
        } catch {}

        supabase.from('campanha_atendimentos').insert({
          campanha_id: campaignId,
          corretor_id: userId,
          cliente_cpf: '00000000000',
          tabulacao: 'SAIU'
        }).then(() => {
          supabase.from('campanhas').select('filtros').eq('id', campaignId).maybeSingle().then(({ data: latestCamp }) => {
            if (latestCamp) {
              const currentSessoes = latestCamp.filtros?.sessoes_corretores || {};
              const nowIso = new Date().toISOString();
              const updatedFiltros = {
                ...(latestCamp.filtros || {}),
                sessoes_corretores: {
                  ...currentSessoes,
                  [userId]: {
                    ...(currentSessoes[userId] || {}),
                    saiu: nowIso
                  }
                }
              };
              supabase.from('campanhas').update({ filtros: updatedFiltros }).eq('id', campaignId).then(() => {});
            }
          });
        });
      }
    };
  }, [userId, campaignId]);

  const loadNextLead = useCallback(async (camp: Campaign, offset: number) => {
    if (!userId) return
    setIsLoading(true)
    setCurrentLead(null)
    setRegistrations([])
    setActiveRegIndex(0)
    setTabulacao("")
    setShowSensitiveData(false)

    try {
      const targetCpf: string | null = null

      // Always use the highly robust, fast, and bug-free mathematical round-robin queue from campanha_membros (same logic as SIAPE).
      // This completely avoids Postgres locks, timeouts, and stateful lead-claiming synchronization bugs.
      console.log("Applying mathematical round robin lead delivery logic from campanha_membros...");

      // Determine table
      let table = 'base_consulta_siape'
      const campaignName = (camp.nome || "").toUpperCase()
      const convenioKey = (camp.filtros?.convenio || "").toLowerCase().trim()

      const TABLE_MAP: Record<string, string> = {
        'siape': 'base_consulta_siape',
        'governo_sp': 'base_consulta_governo_sp',
        'gov_sp': 'base_consulta_governo_sp',
        'govsp': 'base_consulta_governo_sp',
        'governo-sp': 'base_consulta_governo_sp',
        'spprev': 'base_consulta_governo_sp',
        'sp': 'base_consulta_governo_sp',
        'prefeitura_sp': 'base_consulta_prefeitura_sp',
        'pref_sp': 'base_consulta_prefeitura_sp',
        'pmsp': 'base_consulta_prefeitura_sp',
        'governo_pi': 'base_consulta_governo_pi',
        'gov_pi': 'base_consulta_governo_pi',
        'governo_ma': 'base_consulta_governo_ma',
        'gov_ma': 'base_consulta_governo_ma',
        'governo_rr': 'base_consulta_governo_rr',
        'gov_rr': 'base_consulta_governo_rr',
        'governo_rj': 'base_consulta_governo_rj',
        'gov_rj': 'base_consulta_governo_rj',
        'prefeitura_santo_andre': 'base_consulta_prefeitura_santo_andre',
        'prefeitura_contagem': 'base_consulta_prefeitura_contagem',
        'governo_mg': 'base_consulta_governo_mg',
        'gov_mg': 'base_consulta_governo_mg',
        'governo_ms': 'base_consulta_governo_ms',
        'gov_ms': 'base_consulta_governo_ms',
        'prefeitura_natal': 'base_consulta_prefeitura_natal',
        'prefeitura_porto_velho': 'base_consulta_prefeitura_porto_velho',
        'governo_ba': 'base_consulta_governo_ba',
        'gov_ba': 'base_consulta_governo_ba',
        'governo_am': 'base_consulta_governo_am',
        'gov_am': 'base_consulta_governo_am',
        'governo_ce': 'base_consulta_governo_ce',
        'gov_ce': 'base_consulta_governo_ce',
        'governo_ro': 'base_consulta_governo_ro',
        'gov_ro': 'base_consulta_governo_ro',
        'prefeitura_ponta_grossa': 'base_consulta_prefeitura_ponta_grossa',
        'prefeitura_foz_do_iguacu': 'base_consulta_prefeitura_foz_do_iguacu',
        'amazon_prev': 'base_consulta_amazon_prev',
        'amazonprev': 'base_consulta_amazon_prev',
      }

      if (convenioKey && TABLE_MAP[convenioKey]) {
        table = TABLE_MAP[convenioKey]
      } else if (campaignName.includes("SANTO ANDRÉ") || campaignName.includes("SANTO ANDRE")) {
        table = 'base_consulta_prefeitura_santo_andre'
      } else if (campaignName.includes("PONTA GROSSA")) {
        table = 'base_consulta_prefeitura_ponta_grossa'
      } else if (campaignName.includes("FOZ DO IGUAÇU") || campaignName.includes("FOZ DO IGUACU")) {
        table = 'base_consulta_prefeitura_foz_do_iguacu'
      } else if (campaignName.includes("CONTAGEM")) {
        table = 'base_consulta_prefeitura_contagem'
      } else if (campaignName.includes("NATAL")) {
        table = 'base_consulta_prefeitura_natal'
      } else if (campaignName.includes("PORTO VELHO")) {
        table = 'base_consulta_prefeitura_porto_velho'
      } else if (campaignName.includes("AMAZON PREV") || campaignName.includes("AMAZONPREV")) {
        table = 'base_consulta_amazon_prev'
      } else if (
        campaignName.includes("PREFEITURA SP") ||
        campaignName.includes("PREF SAO PAULO") ||
        campaignName.includes("PREF SÃO PAULO") ||
        campaignName.includes("PREF. SAO PAULO") ||
        campaignName.includes("PREF. SÃO PAULO") ||
        campaignName.includes("PREFEITURA DE SAO PAULO") ||
        campaignName.includes("PREFEITURA DE SÃO PAULO") ||
        campaignName.includes("PREF SP") ||
        campaignName.includes("PMSP")
      ) {
        table = 'base_consulta_prefeitura_sp'
      } else if (
        campaignName.includes("GOVERNO SP") ||
        campaignName.includes("GOV SP") ||
        campaignName.includes("GOV. SP") ||
        campaignName.includes("GOV-SP") ||
        campaignName.includes("SPPREV") ||
        campaignName.includes("POLICIA MILITAR") ||
        campaignName.includes("POLÍCIA MILITAR") ||
        campaignName.includes("PM SP") ||
        campaignName.includes("PM-SP") ||
        campaignName.includes("EDUCAÇÃO") ||
        campaignName.includes("EDUCACAO") ||
        campaignName.includes("SEDUC") ||
        campaignName.includes("SÃO PAULO") ||
        campaignName.includes("SAO PAULO")
      ) {
        table = campaignName.includes("PREFEITURA") ? 'base_consulta_prefeitura_sp' : 'base_consulta_governo_sp'
      } else if (campaignName.includes("GOVERNO PI") || campaignName.includes("GOV PI") || campaignName.includes("GOV. PI") || campaignName.includes("GOV-PI") || campaignName.includes("PIAUÍ") || campaignName.includes("PIAUI")) {
        table = 'base_consulta_governo_pi'
      } else if (campaignName.includes("GOVERNO MA") || campaignName.includes("GOV MA") || campaignName.includes("GOV. MA") || campaignName.includes("GOV-MA") || campaignName.includes("MARANHÃO") || campaignName.includes("MARANHAO")) {
        table = 'base_consulta_governo_ma'
      } else if (campaignName.includes("RORAIMA") || campaignName.includes("GOVERNO RR") || campaignName.includes("GOV RR") || /\bRR\b/.test(campaignName)) {
        table = 'base_consulta_governo_rr'
      } else if (campaignName.includes("GOVERNO RJ") || campaignName.includes("GOV RJ") || campaignName.includes("GOV. RJ") || campaignName.includes("GOV-RJ") || campaignName.includes("RIO DE JANEIRO") || campaignName.includes("RIOPREVIDENCIA") || campaignName.includes("RIOPREVIDÊNCIA")) {
        table = 'base_consulta_governo_rj'
      } else if (campaignName.includes("GOVERNO MG") || campaignName.includes("GOV MG") || campaignName.includes("GOV. MG") || campaignName.includes("GOV-MG") || campaignName.includes("MINAS GERAIS")) {
        table = 'base_consulta_governo_mg'
      } else if (campaignName.includes("GOVERNO MS") || campaignName.includes("GOV MS") || campaignName.includes("GOV. MS") || campaignName.includes("GOV-MS") || campaignName.includes("MATO GROSSO DO SUL")) {
        table = 'base_consulta_governo_ms'
      } else if (campaignName.includes("GOVERNO BA") || campaignName.includes("GOV BA") || campaignName.includes("GOV. BA") || campaignName.includes("GOV-BA") || campaignName.includes("BAHIA")) {
        table = 'base_consulta_governo_ba'
      } else if (campaignName.includes("GOVERNO AM") || campaignName.includes("GOV AM") || campaignName.includes("GOV. AM") || campaignName.includes("GOV-AM") || campaignName.includes("AMAZONAS")) {
        table = 'base_consulta_governo_am'
      } else if (campaignName.includes("GOVERNO CE") || campaignName.includes("GOV CE") || campaignName.includes("GOV. CE") || campaignName.includes("GOV-CE") || campaignName.includes("CEARÁ") || campaignName.includes("CEARA")) {
        table = 'base_consulta_governo_ce'
      } else if (campaignName.includes("GOVERNO RO") || campaignName.includes("GOV RO") || campaignName.includes("GOV. RO") || campaignName.includes("GOV-RO") || campaignName.includes("RONDÔNIA") || campaignName.includes("RONDONIA")) {
        table = 'base_consulta_governo_ro'
      }
      
      let data = null;

      if (targetCpf) {
        const paddedTargetCpf = targetCpf.padStart(11, '0')
        const { data: leadData, error: leadError } = await withRetry(() => 
          supabase.from(table).select('*').eq('cpf', paddedTargetCpf).limit(1)
        )
        if (leadError) throw leadError
        data = leadData && leadData.length > 0 ? leadData[0] : null
      } else {
        // Fallback to client-side sequential real-time mathematical distribution querying campanha_membros
        // Fetch up-to-date campaign filters state to read real-time active_claims securely (RLS is disabled on 'campanhas', making this 100% permission-error free!)
        let latestCampData = camp
        try {
          const { data: latestCamp } = await supabase
            .from('campanhas')
            .select('*')
            .eq('id', camp.id)
            .maybeSingle()
          if (latestCamp) {
            latestCampData = latestCamp
          }
        } catch (fErr) {
          console.warn("Could not fetch fresh campanhas row for claims, falling back to cached camp data:", fErr)
        }

        const filters = latestCampData.filtros || {}
        const brokers = filters.corretores_selecionados || []
        const myIndex = brokers.indexOf(userId)

        // Generates a stable shift/hash for brokers who are not explicitly in the list (e.g. from Supervisor distributions)
        // to prevent them from landing on the exact same indexed target.
        let brokerRelIndex = 0
        if (myIndex === -1) {
          const hashVal = userId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
          brokerRelIndex = hashVal
        } else {
          brokerRelIndex = myIndex
        }

        // Parse claims stored in filters.active_claims
        const activeClaims = { ...(filters.active_claims || {}) }
        const tenMinutesAgoMs = Date.now() - 10 * 60 * 1000
        let claimsChanged = false

        // Garbage collection of claims older than 10 minutes, or the current broker's own claims
        Object.entries(activeClaims).forEach(([cid, val]: [string, any]) => {
          const claimTime = val?.created_at ? new Date(val.created_at).getTime() : 0
          if (claimTime < tenMinutesAgoMs || cid === userId) {
            delete activeClaims[cid]
            claimsChanged = true
          }
        })

        // 1 e 2. Buscar atendimentos da campanha e membros em paralelo (com paginação em pares e cache em memória de campanha_membros)
        const fetchAttendedRows = async () => {
          const rows: any[] = []
          let attendedOffset = 0
          const attendedLimit = 1000
          let hasMoreAttended = true

          while (hasMoreAttended) {
            const p1 = withRetry(() =>
              supabase
                .from('campanha_atendimentos')
                .select('cliente_cpf, tabulacao, created_at, corretor_id')
                .eq('campanha_id', camp.id)
                .neq('cliente_cpf', '00000000000')
                .order('id', { ascending: true })
                .range(attendedOffset, attendedOffset + attendedLimit - 1)
            )
            const p2 = withRetry(() =>
              supabase
                .from('campanha_atendimentos')
                .select('cliente_cpf, tabulacao, created_at, corretor_id')
                .eq('campanha_id', camp.id)
                .neq('cliente_cpf', '00000000000')
                .order('id', { ascending: true })
                .range(attendedOffset + attendedLimit, attendedOffset + attendedLimit * 2 - 1)
            )
            const [res1, res2] = await Promise.all([p1, p2])

            if (res1.error) {
              console.warn("Erro ao buscar atendimentos existentes:", res1.error)
              break
            }
            const batch1 = res1.data || []
            if (batch1.length > 0) rows.push(...batch1)
            if (batch1.length < attendedLimit) {
              hasMoreAttended = false
              break
            }

            if (res2.error) {
              attendedOffset += attendedLimit
              continue
            }
            const batch2 = res2.data || []
            if (batch2.length > 0) rows.push(...batch2)
            attendedOffset += attendedLimit * 2
            if (batch2.length < attendedLimit) {
              hasMoreAttended = false
            }
          }
          return rows
        }

        const fetchAllMembers = async () => {
          if (cachedMembersRef.current?.campaignId === camp.id && cachedMembersRef.current.members.length > 0) {
            return cachedMembersRef.current.members
          }

          const members: { cliente_cpf: string | null; convenio?: string | null }[] = []
          let memberOffset = 0
          const memberLimit = 1000
          let hasMoreMembers = true

          while (hasMoreMembers) {
            const p1 = withRetry(() =>
              supabase
                .from('campanha_membros')
                .select('cliente_cpf, convenio')
                .eq('campanha_id', camp.id)
                .order('ordem_fila', { ascending: true })
                .range(memberOffset, memberOffset + memberLimit - 1)
            )
            const p2 = withRetry(() =>
              supabase
                .from('campanha_membros')
                .select('cliente_cpf, convenio')
                .eq('campanha_id', camp.id)
                .order('ordem_fila', { ascending: true })
                .range(memberOffset + memberLimit, memberOffset + memberLimit * 2 - 1)
            )
            const [res1, res2] = await Promise.all([p1, p2])

            if (res1.error) {
              console.error("Erro ao buscar membros da campanha:", res1.error)
              throw res1.error
            }

            const batch1 = res1.data || []
            if (batch1.length > 0) members.push(...batch1)
            if (batch1.length < memberLimit) {
              hasMoreMembers = false
              break
            }

            if (res2.error) {
              memberOffset += memberLimit
              continue
            }
            const batch2 = res2.data || []
            if (batch2.length > 0) members.push(...batch2)
            memberOffset += memberLimit * 2
            if (batch2.length < memberLimit) {
              hasMoreMembers = false
            }
          }

          if (members.length > 0) {
            cachedMembersRef.current = { campaignId: camp.id, members }
          }
          return members
        }

        const [attendedRows, allMembers] = await Promise.all([
          fetchAttendedRows(),
          fetchAllMembers()
        ])

        const attendedCpfs = new Set<string>()
        const reservedCpfs = new Set<string>()

        if (attendedRows.length > 0) {
          const finalTabulatedCpfs = new Set<string>()
          const brokerUniqueCpfs = new Set<string>()
          const activeReservations = new Map<string, { timestamp: number; corretorId: string }>()

          attendedRows.forEach(r => {
            if (!r.cliente_cpf) return
            const cleanCpf = r.cliente_cpf.replace(/\D/g, "").padStart(11, '0')
            if (r.corretor_id === userId) {
              brokerUniqueCpfs.add(cleanCpf)
            }
            if (r.tabulacao === 'RESERVADO') {
              const resTime = r.created_at ? new Date(r.created_at).getTime() : 0
              if (resTime > tenMinutesAgoMs) {
                const existing = activeReservations.get(cleanCpf)
                if (!existing || resTime > existing.timestamp) {
                  activeReservations.set(cleanCpf, { timestamp: resTime, corretorId: r.corretor_id })
                }
              }
            } else if (r.tabulacao && r.tabulacao !== 'ENTROU' && r.tabulacao !== 'SAIU') {
              finalTabulatedCpfs.add(cleanCpf)
            }
          })

          setCompletedCount(brokerUniqueCpfs.size)
          finalTabulatedCpfs.forEach(cpf => attendedCpfs.add(cpf))

          activeReservations.forEach((val, cpf) => {
            if (!finalTabulatedCpfs.has(cpf) && val.corretorId !== userId) {
              reservedCpfs.add(cpf)
            }
          })
        } else {
          setCompletedCount(0)
        }

        // Adiciona garantidamente todos os CPFs tabulados pelo corretor nesta sessão (evita reincidência por latência)
        locallyTabulatedCpfs.current.forEach(cpf => attendedCpfs.add(cpf))

        const claimedCpfs = new Set<string>()

        // Add real-time active claims stored in filters
        Object.entries(activeClaims).forEach(([cid, val]: [string, any]) => {
          if (cid !== userId && val?.cliente_cpf) {
            claimedCpfs.add(val.cliente_cpf.replace(/\D/g, "").padStart(11, '0'))
          }
        })

        // Add robust append-only reservations
        reservedCpfs.forEach(cpf => claimedCpfs.add(cpf))

        // 4. Filtrar pelos CPFs que ainda não foram tabulados e não estão vinculados a outro corretor neste exato momento
        const availableMembers = (allMembers || []).filter(m => {
          if (!m.cliente_cpf) return false;
          const paddedCpf = m.cliente_cpf.replace(/\D/g, "").padStart(11, '0')
          return !attendedCpfs.has(paddedCpf) && !claimedCpfs.has(paddedCpf)
        })

        if (availableMembers.length > 0) {
          const selectedIndex = brokerRelIndex % availableMembers.length
          const campaignHasValidConvenio = Boolean(convenioKey && TABLE_MAP[convenioKey || ''])

          const buildCpfVariants = (rawCpf: string) => {
            const digits = rawCpf.replace(/\D/g, "")
            if (!digits) return [rawCpf]
            const padded = digits.padStart(11, '0')
            const unpadded = digits.replace(/^0+/, '') || digits
            const formatted = `${padded.slice(0, 3)}.${padded.slice(3, 6)}.${padded.slice(6, 9)}-${padded.slice(9, 11)}`
            return Array.from(new Set([padded, unpadded, formatted]))
          }

          const resolveMemberTable = (member: { cliente_cpf: string | null; convenio?: string | null }) => {
            const tempResolvedConvenio =
              member.convenio && member.convenio.toLowerCase() !== 'detect'
                ? member.convenio
                : null

            if (tempResolvedConvenio && TABLE_MAP[tempResolvedConvenio]) {
              return TABLE_MAP[tempResolvedConvenio]
            }
            if (campaignHasValidConvenio) {
              return TABLE_MAP[convenioKey || '']
            }
            if (table && table !== 'base_consulta_siape') {
              return table
            }
            return 'base_consulta_siape'
          }

          const BASE_TO_PROD_TABLE: Record<string, string> = {
            'base_consulta_siape': 'clientes',
            'base_consulta_governo_sp': 'governo_sp_clientes',
            'base_consulta_prefeitura_sp': 'prefeitura_sp_clientes',
            'base_consulta_governo_pi': 'governo_pi_clientes',
            'base_consulta_governo_ma': 'governo_ma_clientes',
            'base_consulta_governo_rr': 'governo_rr_clientes',
            'base_consulta_governo_rj': 'governo_rj_clientes',
            'base_consulta_prefeitura_santo_andre': 'prefeitura_santo_andre_clientes',
            'base_consulta_prefeitura_contagem': 'prefeitura_contagem_clientes',
            'base_consulta_governo_mg': 'governo_mg_clientes',
            'base_consulta_governo_ms': 'governo_ms_clientes',
            'base_consulta_prefeitura_natal': 'prefeitura_natal_clientes',
            'base_consulta_prefeitura_porto_velho': 'prefeitura_porto_velho_clientes',
            'base_consulta_governo_ba': 'governo_ba_clientes',
            'base_consulta_governo_am': 'governo_am_clientes',
            'base_consulta_governo_ce': 'governo_ce_clientes',
            'base_consulta_governo_ro': 'governo_ro_clientes',
            'base_consulta_prefeitura_ponta_grossa': 'prefeitura_ponta_grossa_clientes',
            'base_consulta_prefeitura_foz_do_iguacu': 'prefeitura_foz_do_iguacu_clientes',
            'base_consulta_amazon_prev': 'amazon_prev_clientes',
          }

          const PROD_TO_BASE_TABLE: Record<string, string> = Object.fromEntries(
            Object.entries(BASE_TO_PROD_TABLE).map(([baseTbl, prodTbl]) => [prodTbl, baseTbl])
          )

          const normalizeActiveTable = (sourceTable: string) => PROD_TO_BASE_TABLE[sourceTable] || sourceTable

          // Fast path: tenta o primeiro candidato direto na base_consulta_* (ou na sua *_clientes equivalente)
          const firstMember = availableMembers[selectedIndex]
          const firstCpf = firstMember.cliente_cpf || ""
          const firstTable = resolveMemberTable(firstMember)
          const firstVariants = buildCpfVariants(firstCpf)

          let firstLeadResult = await withRetry(() =>
            supabase.from(firstTable).select('*').in('cpf', firstVariants).limit(1)
          )

          if (
            (firstLeadResult.error || !firstLeadResult.data || firstLeadResult.data.length === 0) &&
            BASE_TO_PROD_TABLE[firstTable]
          ) {
            const prodFirst = await supabase
              .from(BASE_TO_PROD_TABLE[firstTable])
              .select('*')
              .in('cpf', firstVariants)
              .limit(1)
            if (!prodFirst.error && prodFirst.data && prodFirst.data.length > 0) {
              firstLeadResult = prodFirst
            }
          }

          if (!firstLeadResult.error && firstLeadResult.data && firstLeadResult.data.length > 0) {
            data = firstLeadResult.data[0]
            table = normalizeActiveTable(firstTable)
          } else {
            const primarySplitTables = [
              { name: 'base_consulta_prefeitura_sp', convenio: 'prefeitura_sp' },
              { name: 'prefeitura_sp_clientes', convenio: 'prefeitura_sp' },
              { name: 'base_consulta_governo_sp', convenio: 'governo_sp' },
              { name: 'governo_sp_clientes', convenio: 'governo_sp' },
              { name: 'base_consulta_siape', convenio: 'siape' },
              { name: 'clientes', convenio: 'siape' },
            ]

            const secondarySplitTables = [
              { name: 'base_consulta_governo_pi', convenio: 'governo_pi' },
              { name: 'governo_pi_clientes', convenio: 'governo_pi' },
              { name: 'base_consulta_governo_ba', convenio: 'governo_ba' },
              { name: 'governo_ba_clientes', convenio: 'governo_ba' },
              { name: 'base_consulta_governo_ma', convenio: 'governo_ma' },
              { name: 'governo_ma_clientes', convenio: 'governo_ma' },
              { name: 'base_consulta_governo_rr', convenio: 'governo_rr' },
              { name: 'governo_rr_clientes', convenio: 'governo_rr' },
              { name: 'base_consulta_governo_rj', convenio: 'governo_rj' },
              { name: 'governo_rj_clientes', convenio: 'governo_rj' },
              { name: 'base_consulta_prefeitura_santo_andre', convenio: 'prefeitura_santo_andre' },
              { name: 'prefeitura_santo_andre_clientes', convenio: 'prefeitura_santo_andre' },
              { name: 'base_consulta_prefeitura_contagem', convenio: 'prefeitura_contagem' },
              { name: 'prefeitura_contagem_clientes', convenio: 'prefeitura_contagem' },
              { name: 'base_consulta_governo_mg', convenio: 'governo_mg' },
              { name: 'governo_mg_clientes', convenio: 'governo_mg' },
              { name: 'base_consulta_governo_ms', convenio: 'governo_ms' },
              { name: 'governo_ms_clientes', convenio: 'governo_ms' },
              { name: 'base_consulta_prefeitura_natal', convenio: 'prefeitura_natal' },
              { name: 'prefeitura_natal_clientes', convenio: 'prefeitura_natal' },
              { name: 'base_consulta_prefeitura_porto_velho', convenio: 'prefeitura_porto_velho' },
              { name: 'prefeitura_porto_velho_clientes', convenio: 'prefeitura_porto_velho' },
              { name: 'base_consulta_governo_am', convenio: 'governo_am' },
              { name: 'governo_am_clientes', convenio: 'governo_am' },
              { name: 'base_consulta_governo_ce', convenio: 'governo_ce' },
              { name: 'governo_ce_clientes', convenio: 'governo_ce' },
              { name: 'base_consulta_governo_ro', convenio: 'governo_ro' },
              { name: 'governo_ro_clientes', convenio: 'governo_ro' },
              { name: 'base_consulta_prefeitura_ponta_grossa', convenio: 'prefeitura_ponta_grossa' },
              { name: 'prefeitura_ponta_grossa_clientes', convenio: 'prefeitura_ponta_grossa' },
              { name: 'base_consulta_prefeitura_foz_do_iguacu', convenio: 'prefeitura_foz_do_iguacu' },
              { name: 'prefeitura_foz_do_iguacu_clientes', convenio: 'prefeitura_foz_do_iguacu' },
              { name: 'base_consulta_amazon_prev', convenio: 'amazon_prev' },
              { name: 'amazon_prev_clientes', convenio: 'amazon_prev' },
            ]

            const totalAvail = availableMembers.length
            const maxScan = Math.min(totalAvail, 2500)
            const batchSize = 25
            let fallbackBatchAttempts = 0
            const maxFallbackBatchAttempts = 4

            for (let offsetIdx = 0; offsetIdx < maxScan; offsetIdx += batchSize) {
              const batchEnd = Math.min(offsetIdx + batchSize, maxScan)
              const batchItems: {
                pos: number
                member: { cliente_cpf: string | null; convenio?: string | null }
                normCpf: string
                variants: string[]
                preferredTable: string
              }[] = []

              for (let j = offsetIdx; j < batchEnd; j++) {
                const idx = (selectedIndex + j) % totalAvail
                const m = availableMembers[idx]
                if (!m.cliente_cpf) continue
                const normCpf = m.cliente_cpf.replace(/\D/g, "").padStart(11, '0')
                batchItems.push({
                  pos: j,
                  member: m,
                  normCpf,
                  variants: buildCpfVariants(m.cliente_cpf),
                  preferredTable: resolveMemberTable(m)
                })
              }

              if (batchItems.length === 0) continue

              const allBatchVariants = Array.from(new Set(batchItems.flatMap(b => b.variants)))

              // 1. Checar lote de 25 CPFs de uma só vez na(s) tabela(s) preferencial(is)
              const tableGroups = new Map<string, typeof batchItems>()
              batchItems.forEach(item => {
                const arr = tableGroups.get(item.preferredTable) || []
                arr.push(item)
                tableGroups.set(item.preferredTable, arr)
              })

              type CandidateMatch = {
                pos: number
                item: (typeof batchItems)[number]
                sourceTable: string
                convenio?: string
              }
              let matchedCandidate: CandidateMatch | null = null

              const preferredMatches = await Promise.all(
                Array.from(tableGroups.entries()).map(async ([targetTbl, items]): Promise<CandidateMatch | null> => {
                  const groupVariants = Array.from(new Set(items.flatMap(it => it.variants)))
                  const { data: foundCpfs, error: batchErr } = await withRetry(() =>
                    supabase.from(targetTbl).select('cpf').in('cpf', groupVariants)
                  )
                  if (!batchErr && foundCpfs && foundCpfs.length > 0) {
                    const foundSet = new Set(
                      foundCpfs.map((r: any) => String(r.cpf || "").replace(/\D/g, "").padStart(11, '0'))
                    )
                    const winner = items.find(it => foundSet.has(it.normCpf))
                    if (winner) return { pos: winner.pos, item: winner, sourceTable: targetTbl }
                  }

                  const prodTbl = BASE_TO_PROD_TABLE[targetTbl]
                  if (prodTbl) {
                    const { data: prodCpfs, error: prodErr } = await supabase
                      .from(prodTbl)
                      .select('cpf')
                      .in('cpf', groupVariants)
                    if (!prodErr && prodCpfs && prodCpfs.length > 0) {
                      const prodSet = new Set(
                        prodCpfs.map((r: any) => String(r.cpf || "").replace(/\D/g, "").padStart(11, '0'))
                      )
                      const winner = items.find(it => prodSet.has(it.normCpf))
                      if (winner) return { pos: winner.pos, item: winner, sourceTable: prodTbl }
                    }
                  }

                  return null
                })
              )

              for (const m of preferredMatches) {
                if (m && (!matchedCandidate || m.pos < matchedCandidate.pos)) {
                  matchedCandidate = m
                }
              }

              // 2. Se nenhum do lote estiver na tabela preferencial nem em sua *_clientes, busca nas ondas (com limite seguro)
              if (!matchedCandidate && fallbackBatchAttempts < maxFallbackBatchAttempts) {
                fallbackBatchAttempts++
                const checkedTables = new Set<string>()
                tableGroups.forEach((_, k) => {
                  checkedTables.add(k)
                  if (BASE_TO_PROD_TABLE[k]) checkedTables.add(BASE_TO_PROD_TABLE[k])
                })

                const searchBatchInTables = async (tablesList: { name: string; convenio: string }[]): Promise<CandidateMatch | null> => {
                  const toCheck = tablesList.filter(t => !checkedTables.has(t.name))
                  if (toCheck.length === 0) return null

                  const waveRes = await Promise.all(
                    toCheck.map(async (t): Promise<CandidateMatch | null> => {
                      try {
                        const { data: foundCpfs, error: wErr } = await supabase
                          .from(t.name)
                          .select('cpf')
                          .in('cpf', allBatchVariants)
                        if (!wErr && foundCpfs && foundCpfs.length > 0) {
                          const foundSet = new Set(
                            foundCpfs.map((r: any) => String(r.cpf || "").replace(/\D/g, "").padStart(11, '0'))
                          )
                          const winner = batchItems.find(it => foundSet.has(it.normCpf))
                          if (winner) {
                            return { pos: winner.pos, item: winner, sourceTable: t.name, convenio: t.convenio }
                          }
                        }
                      } catch (e) {
                        console.warn(`Erro na busca em lote na tabela ${t.name}:`, e)
                      }
                      return null
                    })
                  )

                  let best: CandidateMatch | null = null
                  for (const r of waveRes) {
                    if (r && (!best || r.pos < best.pos)) best = r
                  }
                  return best
                }

                matchedCandidate = await searchBatchInTables(primarySplitTables)
                if (!matchedCandidate) {
                  matchedCandidate = await searchBatchInTables(secondarySplitTables)
                }
              }

              const winnerMatch = matchedCandidate
              if (winnerMatch) {
                const { data: fullWinner, error: fullWinnerErr } = await withRetry(() =>
                  supabase
                    .from(winnerMatch.sourceTable)
                    .select('*')
                    .in('cpf', winnerMatch.item.variants)
                    .limit(1)
                )

                if (!fullWinnerErr && fullWinner && fullWinner.length > 0) {
                  data = fullWinner[0]
                  table = normalizeActiveTable(winnerMatch.sourceTable)

                  if (winnerMatch.convenio) {
                    winnerMatch.item.member.convenio = winnerMatch.convenio
                    if (winnerMatch.item.member.cliente_cpf) {
                      supabase
                        .from('campanha_membros')
                        .update({ convenio: winnerMatch.convenio })
                        .eq('campanha_id', camp.id)
                        .eq('cliente_cpf', winnerMatch.item.member.cliente_cpf)
                        .then(() => {}, () => {})
                    }
                  }
                  break
                }
              }
            }
          }
        }

        // 6. Criar vínculo temporário para segurar a posse do lead enquanto é trabalhado
        if (data && data.cpf) {
          activeClaims[userId] = {
            cliente_cpf: data.cpf,
            created_at: new Date().toISOString()
          }
          const updatedFiltros = {
            ...filters,
            active_claims: activeClaims
          }

          await Promise.all([
            supabase
              .from('campanhas')
              .update({ filtros: updatedFiltros })
              .eq('id', camp.id)
              .then(
                () => console.log("Successfully recorded live active claim in filters.active_claims!"),
                (filtClaimErr) => console.warn("Could not record active claim in campaign filters:", filtClaimErr)
              ),
            supabase
              .from('campanha_atendimentos')
              .insert({
                campanha_id: camp.id,
                corretor_id: userId,
                cliente_cpf: data.cpf,
                tabulacao: 'RESERVADO'
              })
              .then(
                () => console.log("Successfully recorded robust append-only reservation in campanha_atendimentos!"),
                (resErr) => console.error("Could not record robust append-only reservation in campanha_atendimentos:", resErr)
              )
          ])
        }
      }

      if (data) {
        // Obter telefones e data de nascimento com fallback em todas as variações de colunas
        const rawBirth = data.data_nascimento || data.data_de_nascimento || data.dt_nascimento || data.nascimento || data.data_nasc || null
        const tel1 = data.telefone_1 || data.telefone || data.celular || data.celular_1 || data.tel_1 || data.fone || null
        const tel2 = data.telefone_2 || data.telefone_recado || data.celular_2 || data.tel_2 || data.recado || null
        const tel3 = data.telefone_3 || data.celular_3 || data.tel_3 || null

        // Transform base data to ClientData and Fetch registrations
        const client: ClientData = {
          ...data,
          id: data.id || data.cpf,
          nome: data.nome,
          cpf: data.cpf,
          data_nascimento: rawBirth,
          telefone_1: tel1,
          telefone_2: tel2,
          telefone_3: tel3
        }

        // Enriquecimento automático de Telefones e Data de Nascimento:
        // Se faltar telefone principal ou data de nascimento, consulta base_consulta_prefeitura_sp, clientes e base_consulta_siape
        const cleanCpfDigits = (client.cpf || "").replace(/\D/g, "")
        const paddedCpfStr = cleanCpfDigits.padStart(11, '0')
        if ((!client.telefone_1 || !client.data_nascimento) && cleanCpfDigits) {
          try {
            // 1. Tentar na base_consulta_prefeitura_sp (se já não for a tabela de origem)
            if (table !== 'base_consulta_prefeitura_sp') {
              const { data: prefClient } = await supabase
                .from('base_consulta_prefeitura_sp')
                .select('nome, data_nascimento, telefone_1, telefone_2, telefone_3')
                .or(`cpf.eq.${paddedCpfStr},cpf.eq.${cleanCpfDigits}`)
                .limit(1)
                .maybeSingle()

              if (prefClient) {
                if (!client.data_nascimento && prefClient.data_nascimento) {
                  client.data_nascimento = prefClient.data_nascimento
                }
                if (!client.telefone_1 && prefClient.telefone_1) {
                  client.telefone_1 = prefClient.telefone_1
                }
                if (!client.telefone_2 && prefClient.telefone_2) {
                  client.telefone_2 = prefClient.telefone_2
                }
                if (!client.telefone_3 && prefClient.telefone_3) {
                  client.telefone_3 = prefClient.telefone_3
                }
                if ((!client.nome || client.nome === 'NÃO INFORMADO') && prefClient.nome) {
                  client.nome = prefClient.nome
                }
              }
            }

            // 2. Se ainda faltar telefone, tentar em clientes (base de produção)
            if ((!client.telefone_1 || !client.data_nascimento) && table !== 'clientes') {
              const { data: genClient } = await supabase
                .from('clientes')
                .select('*')
                .or(`cpf.eq.${paddedCpfStr},cpf.eq.${cleanCpfDigits}`)
                .limit(1)
                .maybeSingle()

              if (genClient) {
                if (!client.data_nascimento) {
                  client.data_nascimento = genClient.data_nascimento || genClient.data_de_nascimento || genClient.dt_nascimento || genClient.nascimento || null
                }
                if (!client.telefone_1) {
                  client.telefone_1 = genClient.telefone_1 || genClient.telefone || genClient.celular || null
                }
                if (!client.telefone_2) {
                  client.telefone_2 = genClient.telefone_2 || genClient.telefone_recado || genClient.celular_2 || null
                }
                if (!client.telefone_3) {
                  client.telefone_3 = genClient.telefone_3 || genClient.celular_3 || null
                }
              }
            }

            // 3. Se ainda faltar telefone, tentar em base_consulta_siape
            if ((!client.telefone_1 || !client.data_nascimento) && table !== 'base_consulta_siape') {
              const { data: siapeClient } = await supabase
                .from('base_consulta_siape')
                .select('nome, data_nascimento, telefone_1, telefone_2, telefone_3')
                .or(`cpf.eq.${paddedCpfStr},cpf.eq.${cleanCpfDigits}`)
                .limit(1)
                .maybeSingle()

              if (siapeClient) {
                if (!client.data_nascimento && siapeClient.data_nascimento) {
                  client.data_nascimento = siapeClient.data_nascimento
                }
                if (!client.telefone_1 && siapeClient.telefone_1) {
                  client.telefone_1 = siapeClient.telefone_1
                }
                if (!client.telefone_2 && siapeClient.telefone_2) {
                  client.telefone_2 = siapeClient.telefone_2
                }
                if (!client.telefone_3 && siapeClient.telefone_3) {
                  client.telefone_3 = siapeClient.telefone_3
                }
              }
            }
          } catch (enrichErr) {
            console.warn("Aviso ao enriquecer dados cadastrais do lead:", enrichErr)
          }
        }
        
        setCurrentLead(client)
        setActiveTable(table)
        
        // Fetch detailed registrations if SIAPE
        if (table === 'base_consulta_siape') {
          const matriculaCpfCandidates = Array.from(new Set([client.cpf, paddedCpfStr].filter(Boolean)))
          const { data: regData } = await withRetry(() => 
            supabase
              .from('matriculas')
              .select('*, instituidores(*, itens_credito(*))')
              .in('cliente_cpf', matriculaCpfCandidates)
          )
          
          setRegistrations(regData || [])
        } else if (table === 'base_consulta_prefeitura_sp') {
          const cleanCpf = client.cpf?.replace(/\D/g, '') || ''
          const paddedCpf = cleanCpf.padStart(11, '0')
          
          let pmspData = null
          if (data && data.id) {
            const { data: directData } = await withRetry(() =>
              supabase.from('prefeitura_sp_clientes').select('*').eq('id', data.id).maybeSingle()
            )
            if (directData) pmspData = directData
          }
          if (!pmspData && client.cpf) {
            const { data: searchData } = await withRetry(() =>
              supabase.from('prefeitura_sp_clientes')
                .select('*')
                .or(`cpf.eq.${paddedCpf},cpf.eq.${cleanCpf},cpf.eq.${client.cpf}`)
                .maybeSingle()
            )
            if (searchData) pmspData = searchData
          }

          const targetClientId = pmspData?.id || (typeof data?.id === 'number' || (typeof data?.id === 'string' && !isNaN(Number(data?.id))) ? data?.id : null);
          let idData: any[] | null = null
          if (targetClientId) {
            const { data: fetchedIds } = await withRetry(() =>
              supabase
                .from('prefeitura_sp_identificacoes')
                .select('*, prefeitura_sp_lotacoes(*)')
                .eq('cliente_id', targetClientId)
            )
            if (fetchedIds && fetchedIds.length > 0) idData = fetchedIds
          }

          if (!idData || idData.length === 0) {
            const { data: directIds } = await withRetry(() =>
              supabase
                .from('prefeitura_sp_identificacoes')
                .select('*, prefeitura_sp_lotacoes(*)')
                .or(`cpf.eq.${paddedCpf},cpf.eq.${cleanCpf},identificacao.eq.${cleanCpf}`)
            )
            if (directIds && directIds.length > 0) idData = directIds
          }
          if (idData && idData.length > 0) {
            const mappedRegs = idData.map((r: any) => {
              const lotacoes = (r.prefeitura_sp_lotacoes && r.prefeitura_sp_lotacoes.length > 0)
                ? r.prefeitura_sp_lotacoes.map((l: any) => ({
                    ...l,
                    lotacao: l.lotacao || r.lotacao || r.regime_juridico || data?.lotacao || 'NÃO INFORMADO',
                    orgao: l.orgao || r.orgao || r.secretaria || data?.orgao || 'SP (PMSP)',
                    mb_consignacoes: l.mb_consignacoes || l.bruta_consignacoes || r.mb_consignacoes || r.bruta_consignacoes || data?.mb_consignacoes || data?.bruta_consignacoes || 0,
                    md_consignacoes: l.md_consignacoes || l.liquida_consignacoes || l.margem_35 || r.md_consignacoes || r.liquida_consignacoes || r.margem_35 || data?.md_consignacoes || data?.liquida_consignacoes || data?.margem_35 || data?.margem_emprestimo_consignado || data?.margem_emprestimo || data?.margem_disponivel_emprestimo || 0,
                    mb_cartao_beneficio: l.mb_cartao_beneficio || l.beneficio_bruta_5 || r.mb_cartao_beneficio || r.beneficio_bruta_5 || data?.mb_cartao_beneficio || data?.beneficio_bruta_5 || 0,
                    md_cartao_beneficio: l.md_cartao_beneficio || l.beneficio_liquida_5 || r.md_cartao_beneficio || r.beneficio_liquida_5 || data?.md_cartao_beneficio || data?.beneficio_liquida_5 || data?.margem_cartao_beneficio || 0
                  }))
                : [{
                    lotacao: r.lotacao || r.regime_juridico || data?.lotacao || 'NÃO INFORMADO',
                    orgao: r.orgao || r.secretaria || data?.orgao || 'SP (PMSP)',
                    mb_consignacoes: r.mb_consignacoes || r.bruta_consignacoes || data?.mb_consignacoes || data?.bruta_consignacoes || 0,
                    md_consignacoes: r.md_consignacoes || r.liquida_consignacoes || r.margem_35 || data?.md_consignacoes || data?.liquida_consignacoes || data?.margem_35 || data?.margem_emprestimo_consignado || data?.margem_emprestimo || data?.margem_disponivel_emprestimo || 0,
                    mb_cartao_beneficio: r.mb_cartao_beneficio || r.beneficio_bruta_5 || data?.mb_cartao_beneficio || data?.beneficio_bruta_5 || 0,
                    md_cartao_beneficio: r.md_cartao_beneficio || r.beneficio_liquida_5 || data?.md_cartao_beneficio || data?.beneficio_liquida_5 || data?.margem_cartao_beneficio || 0
                  }];
              return {
                ...r,
                id: r.id,
                numero_matricula: r.identificacao || '---',
                identificacao: r.identificacao || '---',
                situacao_funcional: r.tipo_vinculo || r.situacao_funcional || null,
                salario: 0,
                orgao: lotacoes[0]?.orgao || r.orgao || r.secretaria || null,
                regime_juridico: lotacoes[0]?.lotacao || r.regime_juridico || null,
                uf: 'SP',
                mb_consignacoes: r.mb_consignacoes || data?.mb_consignacoes || lotacoes[0]?.mb_consignacoes || 0,
                md_consignacoes: lotacoes[0]?.md_consignacoes || r.md_consignacoes || data?.md_consignacoes || 0,
                mb_cartao_beneficio: lotacoes[0]?.mb_cartao_beneficio || r.mb_cartao_beneficio || data?.mb_cartao_beneficio || 0,
                md_cartao_beneficio: lotacoes[0]?.md_cartao_beneficio || r.md_cartao_beneficio || data?.md_cartao_beneficio || 0,
                prefeitura_sp_lotacoes: lotacoes
              }
            })
            setRegistrations(mappedRegs)
          } else {
            const lotacoes = [{
              lotacao: data.lotacao || data.regime_juridico || 'NÃO INFORMADO',
              orgao: data.orgao || 'SP (PMSP)',
              mb_consignacoes: data.mb_consignacoes || data.bruta_consignacoes || 0,
              md_consignacoes: data.md_consignacoes || data.liquida_consignacoes || data.margem_35 || data.margem_emprestimo_consignado || data.margem_emprestimo || data.margem_disponivel_emprestimo || 0,
              mb_cartao_beneficio: data.mb_cartao_beneficio || data.beneficio_bruta_5 || 0,
              md_cartao_beneficio: data.md_cartao_beneficio || data.beneficio_liquida_5 || data.margem_cartao_beneficio || 0
            }]
            setRegistrations([{
              id: data.id || data.cpf,
              numero_matricula: data.identificacao || data.matricula || '---',
              identificacao: data.identificacao || data.matricula || '---',
              tipo_vinculo: data.tipo_vinculo || data.vinculo || 'NÃO INFORMADO',
              data_nomeacao: data.data_nomeacao || null,
              uf: 'SP',
              mb_consignacoes: data.mb_consignacoes || data.bruta_consignacoes || 0,
              md_consignacoes: data.md_consignacoes || data.liquida_consignacoes || data.margem_35 || data.margem_emprestimo_consignado || data.margem_emprestimo || data.margem_disponivel_emprestimo || 0,
              mb_cartao_beneficio: data.mb_cartao_beneficio || data.beneficio_bruta_5 || 0,
              md_cartao_beneficio: data.md_cartao_beneficio || data.beneficio_liquida_5 || data.margem_cartao_beneficio || 0,
              prefeitura_sp_lotacoes: lotacoes
            }])
          }
        } else if (table === 'base_consulta_governo_sp') {
          const cleanCpf = client.cpf?.replace(/\D/g, '') || ''
          const paddedCpf = cleanCpf.padStart(11, '0')

          let govSpData = null
          if (data && data.id) {
            const { data: directData } = await withRetry(() =>
              supabase.from('governo_sp_clientes').select('*').eq('id', data.id).maybeSingle()
            )
            if (directData) govSpData = directData
          }
          if (!govSpData && client.cpf) {
            const { data: searchData } = await withRetry(() =>
              supabase.from('governo_sp_clientes')
                .select('*')
                .or(`cpf.eq.${paddedCpf},cpf.eq.${cleanCpf},cpf.eq.${client.cpf}`)
                .maybeSingle()
            )
            if (searchData) govSpData = searchData
          }

          if (govSpData) {
            let leadUpdated = false
            const gBirth = govSpData.data_nascimento || govSpData.data_de_nascimento || govSpData.dt_nascimento || govSpData.nascimento
            const gTel1 = govSpData.telefone_1 || govSpData.telefone || govSpData.celular
            const gTel2 = govSpData.telefone_2 || govSpData.telefone_recado || govSpData.celular_2
            const gTel3 = govSpData.telefone_3 || govSpData.celular_3

            if (!client.data_nascimento && gBirth) {
              client.data_nascimento = gBirth
              leadUpdated = true
            }
            if (!client.telefone_1 && gTel1) {
              client.telefone_1 = gTel1
              leadUpdated = true
            }
            if (!client.telefone_2 && gTel2) {
              client.telefone_2 = gTel2
              leadUpdated = true
            }
            if (!client.telefone_3 && gTel3) {
              client.telefone_3 = gTel3
              leadUpdated = true
            }
            if ((!client.nome || client.nome === 'NÃO INFORMADO') && govSpData.nome) {
              client.nome = govSpData.nome
              leadUpdated = true
            }
            if (leadUpdated) {
              setCurrentLead({ ...client })
            }
          }

          const targetClientId = govSpData?.id || (typeof data?.id === 'number' || (typeof data?.id === 'string' && !isNaN(Number(data?.id))) ? data?.id : null);
          let idData: any[] | null = null
          if (targetClientId) {
            const { data: fetchedIds } = await withRetry(() =>
              supabase
                .from('governo_sp_identificacoes')
                .select('*, governo_sp_lotacoes(*)')
                .eq('cliente_id', targetClientId)
            )
            if (fetchedIds && fetchedIds.length > 0) idData = fetchedIds
          }

          if (!idData || idData.length === 0) {
            const { data: directIds } = await withRetry(() =>
              supabase
                .from('governo_sp_identificacoes')
                .select('*, governo_sp_lotacoes(*)')
                .or(`cpf.eq.${paddedCpf},cpf.eq.${cleanCpf},identificacao.eq.${cleanCpf}`)
            )
            if (directIds && directIds.length > 0) idData = directIds
          }
          if (idData && idData.length > 0) {
            const mappedRegs = idData.map((r: any) => {
              const lotacoes = (r.governo_sp_lotacoes && r.governo_sp_lotacoes.length > 0)
                ? r.governo_sp_lotacoes.map((l: any) => ({
                    ...l,
                    lotacao: l.lotacao || r.lotacao || r.regime_juridico || data?.lotacao || 'NÃO INFORMADO',
                    orgao: l.orgao || r.orgao || r.secretaria || data?.orgao || 'GOVERNO SP',
                    mb_consignacoes: l.mb_consignacoes || l.bruta_consignacoes || r.mb_consignacoes || r.bruta_consignacoes || data?.mb_consignacoes || data?.bruta_consignacoes || 0,
                    md_consignacoes: l.md_consignacoes || l.liquida_consignacoes || l.margem_35 || r.md_consignacoes || r.liquida_consignacoes || r.margem_35 || data?.md_consignacoes || data?.liquida_consignacoes || data?.margem_35 || data?.margem_emprestimo_consignado || data?.margem_emprestimo || data?.margem_disponivel_emprestimo || 0,
                    mb_cartao_credito: l.mb_cartao_credito || l.bruta_5 || r.mb_cartao_credito || r.bruta_5 || data?.mb_cartao_credito || data?.bruta_5 || 0,
                    md_cartao_credito: l.md_cartao_credito || l.liquida_5 || r.md_cartao_credito || r.liquida_5 || data?.md_cartao_credito || data?.liquida_5 || data?.margem_cartao_consignado || data?.margem_cartao || 0,
                    mb_cartao_beneficio: l.mb_cartao_beneficio || l.beneficio_bruta_5 || r.mb_cartao_beneficio || r.beneficio_bruta_5 || data?.mb_cartao_beneficio || data?.beneficio_bruta_5 || 0,
                    md_cartao_beneficio: l.md_cartao_beneficio || l.beneficio_liquida_5 || r.md_cartao_beneficio || r.beneficio_liquida_5 || data?.md_cartao_beneficio || data?.beneficio_liquida_5 || data?.margem_cartao_beneficio || 0
                  }))
                : [{
                    lotacao: r.lotacao || r.regime_juridico || data?.lotacao || 'NÃO INFORMADO',
                    orgao: r.orgao || r.secretaria || data?.orgao || 'GOVERNO SP',
                    mb_consignacoes: r.mb_consignacoes || r.bruta_consignacoes || data?.mb_consignacoes || data?.bruta_consignacoes || 0,
                    md_consignacoes: r.md_consignacoes || r.liquida_consignacoes || r.margem_35 || data?.md_consignacoes || data?.liquida_consignacoes || data?.margem_35 || data?.margem_emprestimo_consignado || data?.margem_emprestimo || data?.margem_disponivel_emprestimo || 0,
                    mb_cartao_credito: r.mb_cartao_credito || r.bruta_5 || data?.mb_cartao_credito || data?.bruta_5 || 0,
                    md_cartao_credito: r.md_cartao_credito || r.liquida_5 || data?.md_cartao_credito || data?.liquida_5 || data?.margem_cartao_consignado || data?.margem_cartao || 0,
                    mb_cartao_beneficio: r.mb_cartao_beneficio || r.beneficio_bruta_5 || data?.mb_cartao_beneficio || data?.beneficio_bruta_5 || 0,
                    md_cartao_beneficio: r.md_cartao_beneficio || r.beneficio_liquida_5 || data?.md_cartao_beneficio || data?.beneficio_liquida_5 || data?.margem_cartao_beneficio || 0
                  }];
              return {
                ...r,
                id: r.id,
                numero_matricula: r.identificacao || '---',
                identificacao: r.identificacao || '---',
                situacao_funcional: r.tipo_vinculo || r.situacao_funcional || null,
                salario: 0,
                orgao: lotacoes[0]?.orgao || r.orgao || r.secretaria || null,
                regime_juridico: lotacoes[0]?.lotacao || r.regime_juridico || null,
                uf: 'SP',
                governo_sp_lotacoes: lotacoes
              }
            })
            setRegistrations(mappedRegs)
          } else {
            const lotacoes = [{
              lotacao: data.lotacao || data.regime_juridico || 'NÃO INFORMADO',
              orgao: data.orgao || 'GOVERNO SP',
              mb_consignacoes: data.mb_consignacoes || data.bruta_consignacoes || 0,
              md_consignacoes: data.md_consignacoes || data.liquida_consignacoes || data.margem_35 || data.margem_emprestimo_consignado || data.margem_emprestimo || data.margem_disponivel_emprestimo || 0,
              mb_cartao_credito: data.mb_cartao_credito || data.bruta_5 || 0,
              md_cartao_credito: data.md_cartao_credito || data.liquida_5 || data.margem_cartao_consignado || data.margem_cartao || 0,
              mb_cartao_beneficio: data.mb_cartao_beneficio || data.beneficio_bruta_5 || 0,
              md_cartao_beneficio: data.md_cartao_beneficio || data.beneficio_liquida_5 || data.margem_cartao_beneficio || 0
            }]
            setRegistrations([{
              id: data.id || data.cpf,
              numero_matricula: data.identificacao || data.matricula || '---',
              identificacao: data.identificacao || data.matricula || '---',
              tipo_vinculo: data.tipo_vinculo || data.vinculo || 'NÃO INFORMADO',
              data_nomeacao: data.data_nomeacao || null,
              uf: 'SP',
              governo_sp_lotacoes: lotacoes
            } as any])
          }
        } else {
          // Wrapped generic data
          const isGovPi = table === 'base_consulta_governo_pi';
          const isGovMa = table === 'base_consulta_governo_ma';
          const isGovRr = table === 'base_consulta_governo_rr';
          const isGovRj = table === 'base_consulta_governo_rj';
          const isSantoAndre = table === 'base_consulta_prefeitura_santo_andre';
          const isPrefContagem = table === 'base_consulta_prefeitura_contagem';
          const isGovMg = table === 'base_consulta_governo_mg';
          const isGovMs = table === 'base_consulta_governo_ms';
          const isPrefNatal = table === 'base_consulta_prefeitura_natal';
          const isPrefPortoVelho = table === 'base_consulta_prefeitura_porto_velho';
          const isGovRo = table === 'base_consulta_governo_ro';
          const isGovCe = table === 'base_consulta_governo_ce';
          const isGovAm = table === 'base_consulta_governo_am';
          const isGovBa = table === 'base_consulta_governo_ba';
          const isPrefPontaGrossa = table === 'base_consulta_prefeitura_ponta_grossa';
          const isPrefFozDoIguacu = table === 'base_consulta_prefeitura_foz_do_iguacu';
          const isAmazonPrev = table === 'base_consulta_amazon_prev';

          const mat = data.matricula || data.identificacao || data.numero_matricula || '---';
          const vinc = data.vinculo || data.situacao_funcional || '---';
          const m35 = data.margem_35 ?? data.margem_disponivel ?? data.margem_emprestimo_consignado ?? data.margem_emprestimo ?? data.margem_disponivel_emprestimo ?? data.margem;
          const mLiq5 = data.liquida_5 ?? data.margem_cartao_consignado ?? data.margem_disponivel_cartao ?? data.margem_cartao;
          const mBenLiq5 = data.beneficio_liquida_5 ?? data.margem_cartao_beneficio;

          const fallbackUf =
            isAmazonPrev ? 'AM' :
            isPrefPontaGrossa ? 'PR' :
            isPrefFozDoIguacu ? 'PR' :
            isGovRo ? 'RO' :
            isGovCe ? 'CE' :
            isGovAm ? 'AM' :
            isGovBa ? 'BA' :
            isSantoAndre ? 'SP' :
            isPrefContagem ? 'MG' :
            isGovMg ? 'MG' :
            isGovMs ? 'MS' :
            isGovRj ? 'RJ' :
            isGovMa ? 'MA' :
            isGovPi ? 'PI' :
            isGovRr ? 'RR' :
            isPrefNatal ? 'RN' :
            isPrefPortoVelho ? 'RO' :
            data.uf;

          const fallbackInstNome =
            isAmazonPrev ? 'AMAZON PREV' :
            isPrefPontaGrossa ? 'PREFEITURA DE PONTA GROSSA' :
            isPrefFozDoIguacu ? 'PREFEITURA DE FOZ DO IGUAÇU' :
            isSantoAndre ? 'PREFEITURA SANTO ANDRÉ' :
            isPrefContagem ? 'PREFEITURA CONTAGEM' :
            isPrefNatal ? 'PREFEITURA DE NATAL' :
            isPrefPortoVelho ? 'PREFEITURA PORTO VELHO' :
            isGovRr ? 'GOVERNO RORAIMA' :
            isGovRj ? 'GOVERNO RIO DE JANEIRO' :
            isGovMg ? 'GOVERNO MINAS GERAIS' :
            isGovMs ? 'GOVERNO MATO GROSSO DO SUL' :
            isGovBa ? 'GOVERNO BAHIA' :
            isGovAm ? 'GOVERNO AMAZONAS' :
            isGovCe ? 'GOVERNO CEARÁ' :
            isGovRo ? 'GOVERNO RONDÔNIA' :
            isGovPi ? 'GOVERNO PIAUÍ' :
            isGovMa ? 'GOVERNO MARANHÃO' :
            '';

          setRegistrations([{
            id: data.id || data.cpf,
            numero_matricula: mat,
            situacao_funcional: vinc,
            salario: data.salario || 0,
            orgao: data.orgao || data.origem,
            origem: data.origem,
            lotacao: data.lotacao,
            regime_juridico: data.regime_juridico,
            uf: data.uf || fallbackUf,
            matricula: mat,
            vinculo: vinc,
            situacao: data.situacao,
            margem_total: data.margem_total,
            margem_disponivel: data.margem_disponivel ?? data.margem,
            margem_total_cartao: data.margem_total_cartao,
            margem_disponivel_cartao: data.margem_disponivel_cartao,
            margem_disponivel_emprestimo: data.margem_disponivel ?? data.margem_disponivel_emprestimo ?? data.margem_emprestimo_consignado ?? data.margem_emprestimo ?? data.margem,
            margem_cartao_consignado: data.margem_cartao_consignado ?? data.margem_disponivel_cartao ?? data.margem_cartao,
            margem_cartao_beneficio: data.margem_cartao_beneficio,
            margem_bruta_cartao: data.margem_bruta_cartao,
            margem_liquida_cartao: data.margem_liquida_cartao,
            instituidores: [{
               id: 'main',
               nome: data.orgao || fallbackInstNome,
               saldo_70: data.saldo_70,
               margem_35: m35,
               bruta_5: data.bruta_5,
               utilizada_5: data.utilizada_5,
               liquida_5: mLiq5,
               beneficio_bruta_5: data.beneficio_bruta_5,
               beneficio_utilizada_5: data.beneficio_utilizada_5,
               beneficio_liquida_5: mBenLiq5,
               itens_credito: []
            }]
          } as unknown as Registration])
        }
      } else {
        toast("Não há mais leads disponíveis nesta campanha seguindo a fila atual.", { icon: "ℹ️" })
      }
    } catch (err: unknown) {
      const error = err as { message?: string }
      console.error("Erro ao carregar lead:", error)
      const errorMsg = error?.message || "Erro ao carregar próximo cliente."
      toast.error(errorMsg)
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  const fetchCampaignAndProgress = useCallback(async () => {
    if (!userId || !campaignId) {
      console.warn("fetchCampaignAndProgress abortado: userId ou campaignId ausente", { userId, campaignId })
      return
    }
    
    // Validar se o campaignId é um UUID válido para evitar erro de sintaxe do Postgres
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(campaignId)) {
      console.error("ID de campanha inválido:", campaignId)
      toast.error("ID de campanha inválido.")
      router.push('/campanhas/distribuicao')
      return
    }
    
    setIsLoading(true)
    console.log("Iniciando carregamento da campanha:", campaignId)
    
    try {
      // 1. Fetch Campaign
      const { data: campaignData, error: campaignError } = await withRetry(() => 
        supabase
          .from('campanhas')
          .select('*')
          .eq('id', campaignId)
          .maybeSingle()
      )
      
      if (campaignError) {
        console.error("Erro Supabase (Camaign):", campaignError)
        throw campaignError
      }
      
      if (!campaignData) {
        toast.error("Campanha não encontrada.")
        router.push('/campanhas/distribuicao')
        return
      }
      
      setCampaign(campaignData)
      console.log("Campanha carregada com sucesso:", campaignData.nome)

      // Registrar horário de entrada
      const sessionKey = `active_session_${campaignId}_${userId}`;
      let isSessionActiveInStorage = false;
      try {
        isSessionActiveInStorage = typeof window !== 'undefined' && sessionStorage.getItem(sessionKey) === 'true';
      } catch {}

      if (isSessionActiveInStorage) {
        hasRegisteredSession.current = true;
      }

      if (!hasRegisteredSession.current) {
        hasRegisteredSession.current = true;
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(sessionKey, 'true');
          }
        } catch {}

        try {
          // Registrar na tabela campanha_atendimentos
          await supabase.from('campanha_atendimentos').insert({
            campanha_id: campaignId,
            corretor_id: userId,
            cliente_cpf: '00000000000',
            tabulacao: 'ENTROU'
          });
          console.log("Horário de entrada registrado no banco (campanha_atendimentos)!");

          // Atualizar filtros legado para compatibilidade visual instantânea
          const currentSessoes = campaignData.filtros?.sessoes_corretores || {};
          const nowIso = new Date().toISOString();
          const updatedFiltros = {
            ...(campaignData.filtros || {}),
            sessoes_corretores: {
              ...currentSessoes,
              [userId]: {
                ...currentSessoes[userId],
                entrou: nowIso,
                saiu: null
              }
            }
          };
          await supabase
            .from('campanhas')
            .update({ filtros: updatedFiltros })
            .eq('id', campaignId);
        } catch (entryTimeErr) {
          console.error("Erro ao registrar horário de entrada:", entryTimeErr);
        }
      }

      // 2. Buscar próximo lead (que também contabiliza o progresso do corretor sem duplicar leitura)
      await loadNextLead(campaignData, 0)
      
    } catch (err: unknown) {
      const error = err as { message?: string; details?: string; hint?: string; code?: string }
      console.error("Erro detalhado ao carregar campanha:", {
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        code: error?.code,
        fullError: error
      })
      const errorMsg = error?.message || "Erro ao carregar dados da campanha."
      toast.error(`Falha ao iniciar: ${errorMsg}`)
    } finally {
      setIsLoading(false)
    }
  }, [userId, campaignId, loadNextLead, router])

  useEffect(() => {
    fetchCampaignAndProgress()
  }, [fetchCampaignAndProgress])

  const handleTabulateAndNext = async () => {
    if (!tabulacao) {
       toast.error("Por favor, selecione uma tabulação.")
       return
     }
     if (!currentLead || !campaign || !userId) return
     
     setIsSubmitting(true)
     try {
       const cleanLeadCpf = currentLead.cpf ? currentLead.cpf.replace(/\D/g, "").padStart(11, '0') : ""
       if (cleanLeadCpf) {
         locallyTabulatedCpfs.current.add(cleanLeadCpf)
       }

       const { error } = await withRetry(() => 
         supabase.from('campanha_atendimentos').insert({
           campanha_id: campaign.id,
           corretor_id: userId,
           cliente_cpf: cleanLeadCpf || currentLead.cpf,
           tabulacao,
           
         })
       )
       
       if (error) throw error

       if (tabulacao === "CLIENTE CHAMADO" && currentLead) {
         try {
           await supabase.from("clientes_chamados").insert({
             campanha_id: campaign.id,
             campanha_nome: campaign.nome,
             usuario_id: userId,
             usuario_nome: perfil?.nome || user?.user_metadata?.nome_completo || "Corretor",
             usuario_funcao: perfil?.role || perfil?.funcao || user?.user_metadata?.funcao || "Corretor",
             cliente_cpf: cleanLeadCpf || currentLead.cpf,
             cliente_nome: currentLead.nome,
             telefones_contatados: currentLead.telefones || [],
             tabulacao: "CLIENTE CHAMADO",
             origem: "CAMPANHA",
             data_chamado: new Date().toISOString().split("T")[0]
           })
         } catch (ccErr) {
           console.warn("Could not record in clientes_chamados:", ccErr)
         }
       }

       // Mark lead as completed in campaign JSON filters and campanha_vinculos statefully
       try {
         const { data: latestCamp } = await supabase.from('campanhas').select('filtros').eq('id', campaign.id).maybeSingle()
         if (latestCamp) {
           const currentFiltros = latestCamp.filtros || {}
           const activeClaims = { ...(currentFiltros.active_claims || {}) }
           delete activeClaims[userId]
           const updatedFiltros = {
             ...currentFiltros,
             active_claims: activeClaims
           }
           await supabase.from('campanhas').update({ filtros: updatedFiltros }).eq('id', campaign.id)
           console.log("Successfully cleared active claim from filters on tabulate!");
         }
       } catch (jErr) {
         console.warn("Could not remove claim from campaign filters on tabulate:", jErr)
       }

       toast.success("Atendimento registrado!")
       setCompletedCount(prev => prev + 1)
       await loadNextLead(campaign, completedCount + 1)
       
     } catch (err) {
      console.error("Erro ao salvar tabulação:", err)
      toast.error("Erro ao salvar atendimento.")
    } finally {
      setIsSubmitting(false)
    }
  }



  const handleExit = async () => {
    if (!campaign || !userId) {
      router.push('/campanhas/distribuicao')
      return
    }

    if (currentLead) {
      if (!tabulacao) {
        toast.error("Por favor, selecione uma tabulação para conseguir sair da campanha.")
        return
      }
      
      setIsSubmitting(true)
      try {
        const cleanLeadCpf = currentLead.cpf ? currentLead.cpf.replace(/\D/g, "").padStart(11, '0') : ""
        if (cleanLeadCpf) {
          locallyTabulatedCpfs.current.add(cleanLeadCpf)
        }

        const { error } = await withRetry(() => 
          supabase.from('campanha_atendimentos').insert({
            campanha_id: campaign.id,
            corretor_id: userId,
            cliente_cpf: cleanLeadCpf || currentLead.cpf,
            tabulacao
          })
        )
        
        if (error) throw error

        if (tabulacao === 'CLIENTE CHAMADO' && currentLead) {
          try {
            await supabase.from('clientes_chamados').insert({
              campanha_id: campaign.id,
              campanha_nome: campaign.nome,
              usuario_id: userId,
              usuario_nome: perfil?.nome || user?.user_metadata?.nome_completo || 'Corretor',
              usuario_funcao: perfil?.role || perfil?.funcao || user?.user_metadata?.funcao || 'Corretor',
              cliente_cpf: cleanLeadCpf || currentLead.cpf,
              cliente_nome: currentLead.nome,
              telefones_contatados: currentLead.telefones || [],
              tabulacao: 'CLIENTE CHAMADO',
              origem: 'CAMPANHA',
              data_chamado: new Date().toISOString().split('T')[0]
            })
          } catch (ccErr) {
            console.warn("Could not record in clientes_chamados:", ccErr)
          }
        }

        // Mark lead as completed in campaign JSON filters and campanha_vinculos statefully
        try {
          const { data: latestCamp } = await supabase.from('campanhas').select('filtros').eq('id', campaign.id).maybeSingle()
          if (latestCamp) {
            const currentFiltros = latestCamp.filtros || {}
            const activeClaims = { ...(currentFiltros.active_claims || {}) }
            delete activeClaims[userId]
            const updatedFiltros = {
              ...currentFiltros,
              active_claims: activeClaims
            }
            await supabase.from('campanhas').update({ filtros: updatedFiltros }).eq('id', campaign.id)
            console.log("Successfully cleared active claim from filters on tabulate!");
          }
        } catch (jErr) {
          console.warn("Could not remove claim from campaign filters on tabulate:", jErr)
        }

        // Claim cleared in filters above; legacy campanha_vinculos update removed (403 RLS)
      } catch (err) {
        console.error("Erro ao salvar tabulação ao sair:", err)
        toast.error("Erro ao salvar atendimento ao sair.")
        setIsSubmitting(false)
        return
      }
    }

    // Registrar horário de saída
    const sessionKey = `active_session_${campaign.id}_${userId}`;
    if (!hasRegisteredExit.current) {
      hasRegisteredExit.current = true;
      try {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem(sessionKey);
        }
      } catch {}

      try {
        // Registrar na tabela campanha_atendimentos
        await supabase.from('campanha_atendimentos').insert({
          campanha_id: campaign.id,
          corretor_id: userId,
          cliente_cpf: '00000000000',
          tabulacao: 'SAIU'
        });
        console.log("Horário de saída registrado no banco (campanha_atendimentos)!");

        // Registrar no visual de sessoes_corretores
        const { data: latestCamp } = await supabase
          .from('campanhas')
          .select('filtros')
          .eq('id', campaign.id)
          .maybeSingle();

        if (latestCamp) {
          const currentSessoes = latestCamp.filtros?.sessoes_corretores || {};
          const nowIso = new Date().toISOString();
          const updatedFiltros = {
            ...(latestCamp.filtros || {}),
            sessoes_corretores: {
              ...currentSessoes,
              [userId]: {
                ...(currentSessoes[userId] || {}),
                saiu: nowIso
              }
            }
          };
          await supabase
            .from('campanhas')
            .update({ filtros: updatedFiltros })
            .eq('id', campaign.id);
        }
      } catch (exitTimeErr) {
        console.error("Erro ao registrar horário de saída:", exitTimeErr);
      }
    }

    toast.success("Atendimento registrado! Saindo...")
    setIsSubmitting(false)
    router.push('/campanhas/distribuicao')
  }

  // --- Formatting Helpers Reused from pesquisa ---
  const formatCurrency = (value: number | null | undefined) => {
    if (value === null || value === undefined) return "R$ 0,00"
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  const maskCPF = (cpf: string) => {
    if (!cpf) return ""
    if (showSensitiveData) {
      return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    }
    return cpf.replace(/(\d{3})\d{6}(\d{2})/, "$1.***.***-$2")
  }

  const maskPhone = (phone: string | null | undefined) => {
    if (!phone) return "NÃO INFORMADO"
    const cleaned = String(phone).replace(/\D/g, "")
    if (!cleaned || cleaned.length < 8 || /^0+$/.test(cleaned)) return "NÃO INFORMADO"

    const localDigits = (cleaned.startsWith("55") && cleaned.length >= 12) ? cleaned.slice(2) : cleaned

    if (showSensitiveData) {
      if (localDigits.length === 11) {
        return localDigits.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
      }
      if (localDigits.length === 10) {
        return localDigits.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3")
      }
      return phone
    }

    if (localDigits.length === 11) {
      return localDigits.replace(/(\d{2})\d{5}(\d{4})/, "($1) *****-$2")
    }
    if (localDigits.length === 10) {
      return localDigits.replace(/(\d{2})\d{4}(\d{4})/, "($1) ****-$2")
    }
    return phone.replace(/\d{4}$/, "****")
  }

  const parseBirthDate = (val: string | null | undefined): Date | null => {
    if (!val) return null
    const str = String(val).trim()
    if (!str || str === '0' || str.toLowerCase() === 'null') return null

    // Se vier no formato brasileiro DD/MM/YYYY ou DD-MM-YYYY
    const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/)
    if (brMatch) {
      const day = parseInt(brMatch[1], 10)
      const month = parseInt(brMatch[2], 10) - 1
      const year = parseInt(brMatch[3], 10)
      const d = new Date(year, month, day)
      return isNaN(d.getTime()) ? null : d
    }

    // Se vier no formato ISO YYYY-MM-DD
    const isoMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/)
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10)
      const month = parseInt(isoMatch[2], 10) - 1
      const day = parseInt(isoMatch[3], 10)
      const d = new Date(year, month, day)
      return isNaN(d.getTime()) ? null : d
    }

    const d = new Date(str)
    return isNaN(d.getTime()) ? null : d
  }

  const formatBirthDate = (val: string | null | undefined): string => {
    const d = parseBirthDate(val)
    if (!d) return "NÃO INFORMADO"
    const day = String(d.getDate()).padStart(2, '0')
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const year = d.getFullYear()
    return `${day}/${month}/${year}`
  }

  const calculateAge = (birthDate: string | null | undefined): number | null => {
    const birth = parseBirthDate(birthDate)
    if (!birth) return null
    const today = new Date()
    let age = today.getFullYear() - birth.getFullYear()
    const m = today.getMonth() - birth.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--
    return isNaN(age) || age < 0 || age > 130 ? null : age
  }

  const getUtilizadaStatus = (bruta: number | null | undefined, liquida: number | null | undefined) => {
    const b = bruta || 0;
    const l = liquida || 0;
    return Math.abs(l - b) > 0.01 ? "SIM" : "NÃO"
  }

  const handlePhoneClick = (phone: string | null | undefined) => {
    if (!phone || phone === '0' || phone === 'NÃO INFORMADO') return;
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) return;
    const finalPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
    window.open(`https://wa.me/${finalPhone}`, '_blank');
  };

  // --- Derived for UI ---
  const allRegs = useMemo(() => {
     return registrations.flatMap(reg => {
       if (!reg.instituidores || reg.instituidores.length === 0) {
         return [{ ...reg, currentInstituidor: reg.orgao ? translateOrgao(reg.orgao) : "NÃO INFORMADO", instituidorData: null }];
       }
       return reg.instituidores.map(inst => ({
         ...reg,
         currentInstituidor: inst.nome ? translateOrgao(inst.nome) : translateOrgao(reg.orgao || ""),
         instituidorData: inst
       }));
     })
  }, [registrations])

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#F8FAFC]">
        <Loader2 className="w-12 h-12 text-slate-300 animate-spin mb-4" />
        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">Carregando fila da campanha...</p>
      </div>
    )
  }

  if (!currentLead) {
    return (
       <div className="flex-1 flex flex-col bg-[#F8FAFC]">
         <Header title={campaign?.nome || "ATENDIMENTO"} />
         <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
           <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6">
             <CheckCircle2 className="w-10 h-10 text-emerald-500" />
           </div>
           <h3 className="text-xl font-black text-[#1C2643] mb-4 uppercase tracking-tight">Fila Concluída!</h3>
           <p className="text-sm text-slate-500 mb-8 font-medium">Você percorreu todos os leads disponíveis para você nesta campanha seguindo a rotação atual.</p>
           <Button onClick={handleExit} className="h-12 px-12 bg-[#171717] hover:bg-black rounded-2xl text-[11px] font-bold uppercase tracking-widest w-full">
             VOLTAR PARA CAMPANHAS
           </Button>
         </div>
       </div>
    )
  }

  const activeReg = allRegs[activeRegIndex]
  const activeInst = activeReg?.instituidorData

  return (
    <div className="flex-1 flex flex-col bg-[#F8FAFC] pb-12">
      <Header title={`${campaign?.nome || "ATENDIMENTO"}`} />
      
      {/* --- Action Bar (Floating Logic) --- */}
      <div className="sticky top-16 lg:top-20 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3.5 shadow-lg">
        <div className="max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-end gap-3 sm:gap-4 w-full">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">Tabulação:</span>
            <Select value={tabulacao} onValueChange={setTabulacao}>
              <SelectTrigger className="w-full sm:w-[220px] h-10 rounded-xl text-[10px] font-bold border-slate-200 bg-white focus:ring-1 focus:ring-slate-300">
                <SelectValue placeholder="SELECIONE O STATUS" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="CLIENTE CHAMADO" className="text-[10px] font-bold">CLIENTE CHAMADO</SelectItem>
                <SelectItem value="NÃO EXISTE WHATSAPP" className="text-[10px] font-bold">NÃO EXISTE WHATSAPP</SelectItem>
                <SelectItem value="WHATSAPP DIVERGENTE" className="text-[10px] font-bold">WHATSAPP DIVERGENTE</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <Button 
                variant="outline" 
                onClick={handleExit}
                className="h-10 px-6 rounded-xl text-[10px] font-bold uppercase border-slate-200 hover:bg-slate-50 flex-1 sm:flex-none whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 mr-2" /> SAIR DA CAMPANHA
            </Button>
            <Button 
                onClick={handleTabulateAndNext}
                disabled={isSubmitting}
                className="h-10 px-8 bg-[#2E2E2E] hover:bg-[#1A1A1A] text-white rounded-xl text-[10px] font-bold uppercase tracking-widest shadow-lg shadow-neutral-100 flex-1 sm:flex-none whitespace-nowrap"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "PRÓXIMO CLIENTE"} <ChevronRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-8 space-y-6 max-w-[1400px] mx-auto w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentLead.cpf}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="space-y-6"
          >
            {/* Dados Pessoais */}
            <Card className="card-shadow border border-slate-200">
              <CardContent className="p-8 space-y-10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                    <h3 className="text-[16px] font-bold text-slate-900">Dados Pessoais</h3>
                  </div>
                  <button 
                    onClick={() => setShowSensitiveData(!showSensitiveData)}
                    className="text-slate-500 hover:text-slate-700 transition-colors p-2 hover:bg-slate-100 rounded-full"
                    id="toggle-sensitive-data"
                  >
                    {showSensitiveData ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-10 gap-x-12">
                  <InfoCard label="Nome" value={currentLead.nome} />
                  <InfoCard label="CPF" value={maskCPF(currentLead.cpf)} />
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Data de Nascimento</p>
                    <div className="flex flex-col">
                      <p className="text-[13px] font-bold text-slate-900">
                        {formatBirthDate(currentLead.data_nascimento)}
                      </p>
                      {currentLead.data_nascimento && calculateAge(currentLead.data_nascimento) !== null && (
                        <p className="text-[10px] font-bold text-slate-400 uppercase">{calculateAge(currentLead.data_nascimento)} Anos</p>
                      )}
                    </div>
                  </div>
                  
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone Principal</p>
                    <div className="flex items-center gap-2">
                      <p 
                        className="text-[13px] font-bold text-slate-900 cursor-pointer hover:text-emerald-600 transition-colors"
                        onClick={() => handlePhoneClick(currentLead.telefone_1)}
                      >
                        {maskPhone(currentLead.telefone_1)}
                      </p>
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone 2</p>
                    <p className="text-[13px] font-bold text-slate-900">{maskPhone(currentLead.telefone_2)}</p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Telefone 3</p>
                    <p className="text-[13px] font-bold text-slate-900">{maskPhone(currentLead.telefone_3)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Matrículas Tabs */}
            {allRegs.length > 0 && (
              <div className="space-y-0">
                <div className="flex flex-wrap gap-1 px-8">
                  {allRegs.map((reg, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveRegIndex(idx)}
                      className={cn(
                        "px-6 py-3 text-[10px] font-bold uppercase tracking-widest transition-all rounded-t-2xl border-x border-t relative z-10 -mb-[1px]",
                        activeRegIndex === idx 
                          ? "bg-white border-slate-200 text-slate-900" 
                          : "bg-slate-50 border-transparent text-slate-400 hover:bg-slate-100"
                      )}
                    >
                      Matrícula {reg.numero_matricula}
                    </button>
                  ))}
                </div>

                {activeReg && (
                  <Card className="card-shadow border border-slate-200 rounded-tl-none">
                    <CardContent className="p-8 space-y-12">
                      {activeTable === 'base_consulta_amazon_prev' ? (
                        <>
                          {/* AMAZON PREV */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-emerald-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (AMAZON PREV)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "AMAZON PREV"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Lotação</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {((activeReg as any).lotacao || activeReg.regime_juridico || "NÃO INFORMADO")}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Situação Funcional</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.situacao_funcional || activeReg.vinculo || "NÃO INFORMADO"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                            <div className="p-5 border border-slate-200 bg-slate-50/70 rounded-2xl space-y-3 text-left">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                SALÁRIO / BENEFÍCIO
                              </p>
                              <div className="flex flex-col">
                                <p className="text-2xl font-black tracking-tighter leading-none mb-1 text-slate-900">
                                  {formatCurrency(Number(activeReg.salario) || 0)}
                                </p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                    BRUTO REGISTRADO
                                  </span>
                                </div>
                              </div>
                            </div>

                            {(() => {
                              const valMargem = Number(activeReg.margem_disponivel) || Number(activeReg.margem_disponivel_emprestimo) || (activeInst?.margem_35 || 0);
                              const isDisponivel = valMargem > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isDisponivel ? "bg-emerald-50/70 border-emerald-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                    MARGEM CONSIGNÁVEL
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-emerald-700", !isDisponivel && "text-red-700")}>
                                      {formatCurrency(valMargem)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isDisponivel ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                        {isDisponivel ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_ponta_grossa' ? (
                        <>
                          {/* Prefeitura de Ponta Grossa */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-amber-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (PREFEITURA DE PONTA GROSSA)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "PREFEITURA DE PONTA GROSSA"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Situação</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {((activeReg as any).situacao || "NÃO INFORMADO")}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                            {/* Margem Total */}
                            {(() => {
                              const valTotal = Number((activeReg as any).margem_total) || 0;
                              return (
                                <div className="p-5 border border-slate-200 bg-slate-50/70 rounded-2xl space-y-3 text-left">
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                    MARGEM TOTAL
                                  </p>
                                  <div className="flex flex-col">
                                    <p className="text-2xl font-black tracking-tighter leading-none mb-1 text-slate-900">
                                      {formatCurrency(valTotal)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                        TOTAL CADASTRADO
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Disponível */}
                            {(() => {
                              const valDisponivel = Number((activeReg as any).margem_disponivel) || Number(activeReg.margem_disponivel_emprestimo) || (activeInst?.margem_35 || 0);
                              const isDisponivel = valDisponivel > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isDisponivel ? "bg-emerald-50/70 border-emerald-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                    MARGEM DISPONÍVEL
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-emerald-700", !isDisponivel && "text-red-700")}>
                                      {formatCurrency(valDisponivel)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isDisponivel ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                        {isDisponivel ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_foz_do_iguacu' ? (
                        <>
                          {/* Prefeitura de Foz do Iguaçu */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-teal-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (PREFEITURA DE FOZ DO IGUAÇU)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão / Origem</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {(activeReg as any).origem || activeReg.orgao || "PREFEITURA DE FOZ DO IGUAÇU"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                            {/* Margem Total */}
                            {(() => {
                              const valTotal = Number((activeReg as any).margem_total) || 0;
                              return (
                                <div className="p-5 border border-slate-200 bg-slate-50/70 rounded-2xl space-y-3 text-left">
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                    MARGEM TOTAL
                                  </p>
                                  <div className="flex flex-col">
                                    <p className="text-2xl font-black tracking-tighter leading-none mb-1 text-slate-900">
                                      {formatCurrency(valTotal)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                        TOTAL CADASTRADO
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Disponível */}
                            {(() => {
                              const valDisponivel = Number((activeReg as any).margem_disponivel) || Number(activeReg.margem_disponivel_emprestimo) || (activeInst?.margem_35 || 0);
                              const isDisponivel = valDisponivel > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isDisponivel ? "bg-emerald-50/70 border-emerald-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                    MARGEM DISPONÍVEL
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-emerald-700", !isDisponivel && "text-red-700")}>
                                      {formatCurrency(valDisponivel)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isDisponivel ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isDisponivel ? "text-emerald-600" : "text-red-600")}>
                                        {isDisponivel ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Total Cartão */}
                            {(() => {
                              const valTotalCartao = Number((activeReg as any).margem_total_cartao) || 0;
                              return (
                                <div className="p-5 border border-slate-200 bg-slate-50/70 rounded-2xl space-y-3 text-left">
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                    MARGEM TOTAL CARTÃO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className="text-2xl font-black tracking-tighter leading-none mb-1 text-slate-900">
                                      {formatCurrency(valTotalCartao)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                        TOTAL CADASTRADO
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Disponível Cartão */}
                            {(() => {
                              const valDispCartao = Number((activeReg as any).margem_disponivel_cartao) || Number(activeReg.margem_cartao_consignado) || (activeInst?.liquida_5 || 0);
                              const isCardDisponivel = valDispCartao > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardDisponivel ? "bg-blue-50/70 border-blue-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardDisponivel ? "text-blue-600" : "text-red-600")}>
                                    MARGEM DISPONÍVEL CARTÃO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-blue-700", !isCardDisponivel && "text-red-700")}>
                                      {formatCurrency(valDispCartao)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardDisponivel ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardDisponivel ? "text-blue-600" : "text-red-600")}>
                                        {isCardDisponivel ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_porto_velho' ? (
                        <>
                          {/* Prefeitura de Porto Velho */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-emerald-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (PREFEITURA DE PORTO VELHO)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "PREF. PORTO VELHO - RO"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                            {/* Margem Empréstimo */}
                            {(() => {
                              const valConsig = activeReg.margem_disponivel_emprestimo ?? (activeInst?.margem_35 || 0);
                              const isConsigAvailable = valConsig > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isConsigAvailable ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM EMPRÉSTIMO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isConsigAvailable ? "text-blue-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valConsig)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isConsigAvailable ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600")}>
                                        {isConsigAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Cartão Consignado */}
                            {(() => {
                              const valCard = activeReg.margem_cartao_consignado ?? (activeInst?.liquida_5 || 0);
                              const isCardAvailable = valCard > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardAvailable ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO CONSIGNADO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isCardAvailable ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valCard)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardAvailable ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600")}>
                                        {isCardAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_natal' ? (
                        <>
                          {/* Prefeitura de Natal */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-sky-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (PREFEITURA DE NATAL)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "PREFEITURA DE NATAL"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
                            {/* Margem Empréstimo Consignado */}
                            {(() => {
                              const valConsig = activeReg.margem_disponivel_emprestimo ?? (activeInst?.margem_35 || 0);
                              const isConsigAvailable = valConsig > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isConsigAvailable ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM EMPRÉSTIMO CONSIGNADO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isConsigAvailable ? "text-blue-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valConsig)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isConsigAvailable ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600")}>
                                        {isConsigAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Cartão Consignado */}
                            {(() => {
                              const valCard = activeReg.margem_cartao_consignado ?? (activeInst?.liquida_5 || 0);
                              const isCardAvailable = valCard > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardAvailable ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO CONSIGNADO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isCardAvailable ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valCard)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardAvailable ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600")}>
                                        {isCardAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Cartão Benefício */}
                            {(() => {
                              const valBenef = activeReg.margem_cartao_beneficio ?? (activeInst?.beneficio_liquida_5 || 0);
                              const isBenefAvailable = valBenef > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isBenefAvailable ? "bg-purple-50 border-purple-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isBenefAvailable ? "text-purple-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO BENEFÍCIO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isBenefAvailable ? "text-purple-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valBenef)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isBenefAvailable ? "bg-purple-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isBenefAvailable ? "text-purple-600" : "text-red-600")}>
                                        {isBenefAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_governo_ms' ? (
                        <>
                          {/* Governo MS */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-teal-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (GOVERNO DO MATO GROSSO DO SUL)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "GOVERNO MATO GROSSO DO SUL"}
                                </p>
                              </div>
                            </div>
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_governo_rr' ? (
                        <>
                          {/* Governo RR */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-orange-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (GOVERNO RORAIMA)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "GOVERNO RORAIMA"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                            {/* Margem Empréstimo */}
                            {(() => {
                              const valConsig = activeReg.margem_disponivel_emprestimo ?? (activeInst?.margem_35 || 0);
                              const isConsigAvailable = valConsig > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isConsigAvailable ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM EMPRÉSTIMO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isConsigAvailable ? "text-blue-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valConsig)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isConsigAvailable ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600")}>
                                        {isConsigAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Cartão */}
                            {(() => {
                              const valCard = activeReg.margem_cartao_consignado ?? (activeInst?.liquida_5 || 0);
                              const isCardAvailable = valCard > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardAvailable ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isCardAvailable ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valCard)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardAvailable ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600")}>
                                        {isCardAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_contagem' ? (
                        <>
                          {/* Prefeitura de Contagem */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-amber-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (PREFEITURA DE CONTAGEM)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "PREFEITURA DE CONTAGEM"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                            {/* Margem Empréstimo */}
                            {(() => {
                              const valConsig = activeReg.margem_disponivel_emprestimo ?? (activeInst?.margem_35 || 0);
                              const isConsigAvailable = valConsig > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isConsigAvailable ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM EMPRÉSTIMO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isConsigAvailable ? "text-blue-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valConsig)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isConsigAvailable ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600")}>
                                        {isConsigAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Cartão */}
                            {(() => {
                              const valCard = activeReg.margem_cartao_consignado ?? (activeInst?.liquida_5 || 0);
                              const isCardAvailable = valCard > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardAvailable ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isCardAvailable ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(valCard)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardAvailable ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600")}>
                                        {isCardAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_governo_mg' ? (
                        <>
                          {/* Governo MG */}
                          <div className="space-y-8 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-indigo-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (GOVERNO DE MINAS GERAIS)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || activeReg.numero_matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || activeReg.situacao_funcional || "NÃO INFORMADO"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "GOVERNO MINAS GERAIS"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                            {/* Saldo 70% */}
                            {(() => {
                              const val = Number(activeReg.margem_70) || 0;
                              const isPositive = val > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isPositive ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600 truncate")}>
                                    SALDO 70%
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isPositive ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(val)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600")}>
                                        {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Margem Empréstimo */}
                            {(() => {
                              const val = Number(activeReg.margem_emprestimo ?? activeReg.margem_disponivel_emprestimo ?? (activeInst?.margem_35 || 0));
                              const isPositive = val > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isPositive ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM EMPRÉSTIMO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isPositive ? "text-blue-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(val)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isPositive ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-blue-600" : "text-red-600")}>
                                        {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Cartão Crédito */}
                            {(() => {
                              const val = Number(activeReg.cartao_credito) || 0;
                              const isPositive = val > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isPositive ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600 truncate")}>
                                    CARTÃO CRÉDITO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isPositive ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(val)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600")}>
                                        {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Cartão Benefício */}
                            {(() => {
                              const val = Number(activeReg.cartao_beneficio ?? (activeReg as any).margem_beneficio) || 0;
                              const isPositive = val > 0;
                              return (
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isPositive ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600 truncate")}>
                                    CARTÃO BENEFÍCIO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1", isPositive ? "text-emerald-700" : "text-red-700 font-bold")}>
                                      {formatCurrency(val)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600")}>
                                        {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_santo_andre' ? (
                        <>
                          {/* Prefeitura de Santo André */}
                          <div className="space-y-10 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans font-medium tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (SANTO ANDRÉ)
                              </h3>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "---"}
                                </p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.vinculo || "---"}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-6 mt-6">
                            <div className="flex items-center gap-2">
                              <div className="w-1 h-3.5 bg-violet-600 rounded-full"></div>
                              <h4 className="text-[10px] font-black text-slate-700 uppercase tracking-widest">Margens de Cartão</h4>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="p-4 bg-[#F1F5F9] border border-slate-200 rounded-2xl">
                                <p className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1">Margem Bruta Cartão</p>
                                <p className="text-xl font-black text-slate-900">
                                  {formatCurrency((activeReg as any).margem_bruta_cartao)}
                                </p>
                              </div>
                              {(() => {
                                const isPositive = (Number((activeReg as any).margem_liquida_cartao) || 0) > 0;
                                return (
                                  <div className={cn(
                                    "p-4 border rounded-2xl",
                                    isPositive ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"
                                  )}>
                                    <p className={cn("text-[9px] font-bold uppercase tracking-widest mb-1", isPositive ? "text-emerald-700" : "text-red-700")}>Margem Líquida Cartão</p>
                                    <p className={cn("text-xl font-black", isPositive ? "text-emerald-700" : "text-red-700")}>
                                      {formatCurrency((activeReg as any).margem_liquida_cartao)}
                                    </p>
                                    <div className="flex items-center gap-1.5 mt-2">
                                      <div className={cn("w-1.5 h-1.5 rounded-full", isPositive ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <p className={cn("text-[8px] font-bold uppercase tracking-widest", isPositive ? "text-emerald-600" : "text-red-600")}>
                                        {isPositive ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </p>
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </>
                      ) : activeReg.uf === 'PI' ? (
                        <>
                          {/* Governo PI - Visual Layout equal to ACESSAR CLIENTE modal */}
                          <div className="space-y-10 text-left">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest font-sans font-medium tracking-tight">
                                INFORMAÇÕES DA MATRÍCULA (GOVERNO PIAUÍ)
                              </h3>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 text-left">
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Matrícula</p>
                                <p className="text-[12px] font-bold text-slate-900">{activeReg.matricula || "---"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Vínculo</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase">{activeReg.vinculo || "NÃO INFORMADO"}</p>
                              </div>
                              <div className="space-y-1">
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                <p className="text-[12px] font-bold text-slate-900 uppercase truncate">
                                  {activeReg.orgao || "---"}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Margens Grid PI - Side-by-side as shown in ACESSAR CLIENTE */}
                          {(() => {
                            const valConsig = activeReg.margem_disponivel_emprestimo ?? 0;
                            const valCard = activeReg.margem_cartao_consignado ?? 0;
                            const valBenef = activeReg.margem_cartao_beneficio ?? 0;

                            const isConsigAvailable = valConsig > 0;
                            const isCardAvailable = valCard > 0;
                            const isBenefAvailable = valBenef > 0;

                            return (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                {/* Margem Disponível Empréstimo */}
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isConsigAvailable ? "bg-blue-50/70 border-blue-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600 truncate")}>
                                    MARGEM DISPONÍVEL EMPRÉSTIMO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-blue-700", !isConsigAvailable && "text-red-700")}>
                                      {formatCurrency(valConsig)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isConsigAvailable ? "bg-blue-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isConsigAvailable ? "text-blue-600" : "text-red-600")}>
                                        {isConsigAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Margem Cartão Consignado */}
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isCardAvailable ? "bg-emerald-50/70 border-emerald-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO CONSIGNADO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-emerald-700", !isCardAvailable && "text-red-700")}>
                                      {formatCurrency(valCard)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isCardAvailable ? "bg-emerald-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isCardAvailable ? "text-emerald-600" : "text-red-600")}>
                                        {isCardAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Margem Cartão Benefício */}
                                <div className={cn(
                                  "p-5 border rounded-2xl space-y-3 text-left",
                                  isBenefAvailable ? "bg-purple-50/70 border-purple-100" : "bg-red-50/75 border-red-100"
                                )}>
                                  <p className={cn("text-[10px] font-bold uppercase tracking-widest", isBenefAvailable ? "text-purple-600" : "text-red-600 truncate")}>
                                    MARGEM CARTÃO BENEFÍCIO
                                  </p>
                                  <div className="flex flex-col">
                                    <p className={cn("text-2xl font-black tracking-tighter leading-none mb-1 text-purple-700", !isBenefAvailable && "text-red-700")}>
                                      {formatCurrency(valBenef)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className={cn("w-2 h-2 rounded-full", isBenefAvailable ? "bg-purple-500" : "bg-red-500")}></div>
                                      <span className={cn("text-[10px] font-bold uppercase tracking-widest", isBenefAvailable ? "text-purple-600" : "text-red-600")}>
                                        {isBenefAvailable ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      ) : activeTable === 'base_consulta_prefeitura_sp' ? (
                        <>
                          {/* Prefeitura de São Paulo (PMSP) */}
                          {(() => {
                            const reg = activeReg as any;
                            const lotacoes = reg.prefeitura_sp_lotacoes || [];
                            const lotacao = lotacoes[0] || {};
                            const lead = currentLead as any;

                            const mb_consignacoes = Number(reg.mb_consignacoes || lead?.mb_consignacoes || lotacao.mb_consignacoes || lotacao.bruta_consignacoes || reg.bruta_consignacoes || reg.margem_bruta_consignacoes || lead?.bruta_consignacoes || 0);
                            const md_consignacoes = Number(lotacao.md_consignacoes || lotacao.liquida_consignacoes || lotacao.margem_35 || reg.md_consignacoes || reg.liquida_consignacoes || reg.margem_35 || lead?.md_consignacoes || lead?.liquida_consignacoes || lead?.margem_35 || lead?.margem_emprestimo_consignado || lead?.margem_emprestimo || lead?.margem_disponivel_emprestimo || 0);

                            const mb_cartao_beneficio = Number(lotacao.mb_cartao_beneficio || lotacao.bruta_cartao_beneficio || lotacao.beneficio_bruta_5 || reg.mb_cartao_beneficio || reg.beneficio_bruta_5 || lead?.mb_cartao_beneficio || lead?.beneficio_bruta_5 || 0);
                            const md_cartao_beneficio = Number(lotacao.md_cartao_beneficio || lotacao.liquida_cartao_beneficio || lotacao.beneficio_liquida_5 || reg.md_cartao_beneficio || reg.beneficio_liquida_5 || lead?.md_cartao_beneficio || lead?.beneficio_liquida_5 || lead?.margem_cartao_beneficio || 0);

                            const getMarginLogic = (bruta: number, liquida_db: number) => {
                              const b = Number(bruta) || 0;
                              const l = Number(liquida_db) || 0;
                              let status: 'SIM' | 'NÃO' | 'PARCIAL' = 'NÃO';
                              if (l <= 0) {
                                status = 'SIM';
                              } else if (l < b) {
                                status = 'PARCIAL';
                              } else {
                                status = 'NÃO';
                              }
                              return { 
                                status, 
                                liquida_val: l,
                                label: l > 0 ? 'DISPONÍVEL' : 'INDISPONÍVEL'
                              };
                            };

                            const getCardLogic = (bruta: number, liquida_db: number) => {
                              const l = Number(liquida_db) || 0;
                              const used = l <= 0;
                              return {
                                status: used ? 'SIM' : 'NÃO' as const,
                                liquida_val: l,
                                label: l > 0 ? 'DISPONÍVEL' : 'INDISPONÍVEL'
                              };
                            };

                            const consignacoes = getMarginLogic(mb_consignacoes, md_consignacoes);
                            const beneficio = getCardLogic(mb_cartao_beneficio, md_cartao_beneficio);

                            const formatDateLocal = (dateStr: string | null) => {
                              if (!dateStr) return "---";
                              try {
                                const [year, month, day] = dateStr.split("T")[0].split("-");
                                return `${day}/${month}/${year}`;
                              } catch {
                                return dateStr;
                              }
                            };

                            return (
                              <div className="space-y-10 sm:space-y-12 text-left">
                                <div className="space-y-8 sm:space-y-10">
                                  <div className="flex items-center gap-3">
                                    <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                    <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Informações da Identificação (PMSP)</h3>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-8 sm:gap-y-10 gap-x-6 sm:gap-x-12">
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Identificação</p>
                                      <p className="text-[13px] font-bold text-slate-900">{reg.identificacao || reg.matricula || reg.numero_matricula || "---"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Data da Nomeação</p>
                                      <p className="text-[13px] font-bold text-slate-900">{formatDateLocal(reg.data_nomeacao)}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Tipo de Vínculo</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{reg.tipo_vinculo || reg.vinculo || reg.situacao_funcional || "NÃO INFORMADO"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Lotação</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{lotacao.lotacao || reg.regime_juridico || "NÃO INFORMADO"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{lotacao.orgao || "SP (PMSP)"}</p>
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-6">
                                  {/* Consignações */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta Consignações</p>
                                      <p className="text-[17px] font-bold text-slate-900">{formatCurrency(mb_consignacoes)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      consignacoes.status === 'SIM' ? "bg-red-100/50 border-red-200" : 
                                      consignacoes.status === 'PARCIAL' ? "bg-slate-100/80 border-slate-200" : 
                                      "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", 
                                        consignacoes.status === 'SIM' ? "text-red-700/60" : 
                                        consignacoes.status === 'PARCIAL' ? "text-slate-500" : 
                                        "text-emerald-700/60"
                                      )}>Utilizada</p>
                                      <p className={cn("text-[17px] font-bold uppercase", 
                                        consignacoes.status === 'SIM' ? "text-red-700" : 
                                        consignacoes.status === 'PARCIAL' ? "text-slate-600" : 
                                        "text-emerald-700"
                                      )}>{consignacoes.status}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      consignacoes.liquida_val > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", consignacoes.liquida_val > 0 ? "text-emerald-700/60" : "text-red-700/60")}>Líquida</p>
                                      <div className="flex flex-col">
                                        <p className={cn("text-[17px] font-bold", consignacoes.liquida_val > 0 ? "text-emerald-700" : "text-red-700")}>{formatCurrency(consignacoes.liquida_val)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", consignacoes.liquida_val > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", consignacoes.liquida_val > 0 ? "text-emerald-600" : "text-red-600")}>
                                            {consignacoes.label}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Cartão Benefício */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta Cartão Benefício</p>
                                      <p className="text-[17px] font-bold text-slate-900">{formatCurrency(mb_cartao_beneficio)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      beneficio.status === 'SIM' ? "bg-red-100/50 border-red-200" : "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", 
                                        beneficio.status === 'SIM' ? "text-red-700/60" : "text-emerald-700/60"
                                      )}>Utilizada</p>
                                      <p className={cn("text-[17px] font-bold uppercase", 
                                        beneficio.status === 'SIM' ? "text-red-700" : "text-emerald-700"
                                      )}>{beneficio.status}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      beneficio.liquida_val > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", beneficio.liquida_val > 0 ? "text-emerald-700/60" : "text-red-700/60")}>Líquida</p>
                                      <div className="flex flex-col">
                                        <p className={cn("text-[17px] font-bold", beneficio.liquida_val > 0 ? "text-emerald-700" : "text-red-700")}>{formatCurrency(beneficio.liquida_val)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", beneficio.liquida_val > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", beneficio.liquida_val > 0 ? "text-emerald-600" : "text-red-600")}>
                                            {beneficio.label}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      ) : activeTable === 'base_consulta_governo_sp' ? (
                        <>
                          {/* Governo SP */}
                          {(() => {
                            const reg = activeReg as any;
                            const lotacoes = reg.governo_sp_lotacoes || [];
                            const lotacao = lotacoes[0] || {};
                            const lead = currentLead as any;

                            const mb_consignacoes = Number(lotacao.mb_consignacoes || lotacao.bruta_consignacoes || reg.mb_consignacoes || reg.bruta_consignacoes || reg.margem_bruta_consignacoes || lead?.mb_consignacoes || lead?.bruta_consignacoes || 0);
                            const md_consignacoes = Number(lotacao.md_consignacoes || lotacao.liquida_consignacoes || lotacao.margem_35 || reg.md_consignacoes || reg.liquida_consignacoes || reg.margem_35 || lead?.md_consignacoes || lead?.liquida_consignacoes || lead?.margem_35 || lead?.margem_emprestimo_consignado || lead?.margem_emprestimo || lead?.margem_disponivel_emprestimo || 0);

                            const mb_cartao_credito = Number(lotacao.mb_cartao_credito || lotacao.bruta_cartao_credito || lotacao.bruta_5 || reg.mb_cartao_credito || reg.bruta_5 || lead?.mb_cartao_credito || lead?.bruta_5 || 0);
                            const md_cartao_credito = Number(lotacao.md_cartao_credito || lotacao.liquida_cartao_credito || lotacao.liquida_5 || reg.md_cartao_credito || reg.liquida_5 || lead?.md_cartao_credito || lead?.liquida_5 || lead?.margem_cartao_consignado || lead?.margem_cartao || 0);

                            const mb_cartao_beneficio = Number(lotacao.mb_cartao_beneficio || lotacao.bruta_cartao_beneficio || lotacao.beneficio_bruta_5 || reg.mb_cartao_beneficio || reg.beneficio_bruta_5 || lead?.mb_cartao_beneficio || lead?.beneficio_bruta_5 || 0);
                            const md_cartao_beneficio = Number(lotacao.md_cartao_beneficio || lotacao.liquida_cartao_beneficio || lotacao.beneficio_liquida_5 || reg.md_cartao_beneficio || reg.beneficio_liquida_5 || lead?.md_cartao_beneficio || lead?.beneficio_liquida_5 || lead?.margem_cartao_beneficio || 0);

                            const getMarginLogic = (bruta: number, liquida_db: number) => {
                              const b = Number(bruta) || 0;
                              const l = Number(liquida_db) || 0;
                              let status: 'SIM' | 'NÃO' | 'PARCIAL' = 'NÃO';
                              if (l > 0) {
                                status = (b > 0 && l < b) ? 'PARCIAL' : 'NÃO';
                              } else {
                                status = b > 0 ? 'SIM' : 'NÃO';
                              }
                              return { 
                                status, 
                                liquida_val: l,
                                label: l > 0 ? 'DISPONÍVEL' : 'INDISPONÍVEL'
                              };
                            };

                            const getCardLogic = (bruta: number, liquida_db: number) => {
                              const l = Number(liquida_db) || 0;
                              const used = l <= 0;
                              return {
                                status: used ? 'SIM' : 'NÃO' as const,
                                liquida_val: l,
                                label: l > 0 ? 'DISPONÍVEL' : 'INDISPONÍVEL'
                              };
                            };

                            const consignacoes = getMarginLogic(mb_consignacoes, md_consignacoes);
                            const cartao = getCardLogic(mb_cartao_credito, md_cartao_credito);
                            const beneficio = getCardLogic(mb_cartao_beneficio, md_cartao_beneficio);

                            const formatDateLocal = (dateStr: string | null) => {
                              if (!dateStr) return "---";
                              try {
                                const [year, month, day] = dateStr.split("T")[0].split("-");
                                return `${day}/${month}/${year}`;
                              } catch {
                                return dateStr;
                              }
                            };

                            return (
                              <div className="space-y-10 sm:space-y-12 text-left">
                                <div className="space-y-8 sm:space-y-10">
                                  <div className="flex items-center gap-3">
                                    <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                    <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Informações da Identificação (GOVERNO SP)</h3>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-8 sm:gap-y-10 gap-x-6 sm:gap-x-12">
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Identificação</p>
                                      <p className="text-[13px] font-bold text-slate-900">{reg.identificacao || reg.matricula || reg.numero_matricula || "---"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Data da Nomeação</p>
                                      <p className="text-[13px] font-bold text-slate-900">{formatDateLocal(reg.data_nomeacao)}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Tipo de Vínculo</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{reg.tipo_vinculo || reg.vinculo || reg.situacao_funcional || "NÃO INFORMADO"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Lotação</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{lotacao.lotacao || reg.regime_juridico || "NÃO INFORMADO"}</p>
                                    </div>
                                    <div className="space-y-1.5">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Órgão</p>
                                      <p className="text-[13px] font-bold text-slate-900 uppercase">{lotacao.orgao || "GOVERNO SP"}</p>
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-6">
                                  {/* Consignações */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta Consignações</p>
                                      <p className="text-[17px] font-bold text-slate-900">{formatCurrency(mb_consignacoes)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      consignacoes.status === 'SIM' ? "bg-red-100/50 border-red-200" : 
                                      consignacoes.status === 'PARCIAL' ? "bg-slate-100/80 border-slate-200" : 
                                      "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", 
                                        consignacoes.status === 'SIM' ? "text-red-700/60" : 
                                        consignacoes.status === 'PARCIAL' ? "text-slate-500" : 
                                        "text-emerald-700/60"
                                      )}>Utilizada</p>
                                      <p className={cn("text-[17px] font-bold uppercase", 
                                        consignacoes.status === 'SIM' ? "text-red-700" : 
                                        consignacoes.status === 'PARCIAL' ? "text-slate-600" : 
                                        "text-emerald-700"
                                      )}>{consignacoes.status}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      consignacoes.liquida_val > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", consignacoes.liquida_val > 0 ? "text-emerald-700/60" : "text-red-700/60")}>Líquida</p>
                                      <div className="flex flex-col">
                                        <p className={cn("text-[17px] font-bold", consignacoes.liquida_val > 0 ? "text-emerald-700" : "text-red-700")}>{formatCurrency(consignacoes.liquida_val)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", consignacoes.liquida_val > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", consignacoes.liquida_val > 0 ? "text-emerald-600" : "text-red-600")}>
                                            {consignacoes.label}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Cartão Crédito */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta Cartão Crédito</p>
                                      <p className="text-[17px] font-bold text-slate-900">{formatCurrency(mb_cartao_credito)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      cartao.status === 'SIM' ? "bg-red-100/50 border-red-200" : "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", 
                                        cartao.status === 'SIM' ? "text-red-700/60" : "text-emerald-700/60"
                                      )}>Utilizada</p>
                                      <p className={cn("text-[17px] font-bold uppercase", 
                                        cartao.status === 'SIM' ? "text-red-700" : "text-emerald-700"
                                      )}>{cartao.status}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      cartao.liquida_val > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", cartao.liquida_val > 0 ? "text-emerald-700/60" : "text-red-700/60")}>Líquida</p>
                                      <div className="flex flex-col">
                                        <p className={cn("text-[17px] font-bold", cartao.liquida_val > 0 ? "text-emerald-700" : "text-red-700")}>{formatCurrency(cartao.liquida_val)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", cartao.liquida_val > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", cartao.liquida_val > 0 ? "text-emerald-600" : "text-red-600")}>
                                            {cartao.label}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Cartão Benefício */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Bruta Cartão Benefício</p>
                                      <p className="text-[17px] font-bold text-slate-900">{formatCurrency(mb_cartao_beneficio)}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      beneficio.status === 'SIM' ? "bg-red-100/50 border-red-200" : "bg-emerald-100/50 border-emerald-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", 
                                        beneficio.status === 'SIM' ? "text-red-700/60" : "text-emerald-700/60"
                                      )}>Utilizada</p>
                                      <p className={cn("text-[17px] font-bold uppercase", 
                                        beneficio.status === 'SIM' ? "text-red-700" : "text-emerald-700"
                                      )}>{beneficio.status}</p>
                                    </div>
                                    <div className={cn(
                                      "p-3.5 border rounded-xl space-y-0.5",
                                      beneficio.liquida_val > 0 ? "bg-emerald-100/50 border-emerald-200" : "bg-red-100/50 border-red-200"
                                    )}>
                                      <p className={cn("text-[9px] font-bold uppercase tracking-widest", beneficio.liquida_val > 0 ? "text-emerald-700/60" : "text-red-700/60")}>Líquida</p>
                                      <div className="flex flex-col">
                                        <p className={cn("text-[17px] font-bold", beneficio.liquida_val > 0 ? "text-emerald-700" : "text-red-700")}>{formatCurrency(beneficio.liquida_val)}</p>
                                        <div className="flex items-center gap-1.5">
                                          <div className={cn("w-1.5 h-1.5 rounded-full", beneficio.liquida_val > 0 ? "bg-emerald-600" : "bg-red-600")}></div>
                                          <span className={cn("text-[8px] font-bold uppercase tracking-widest", beneficio.liquida_val > 0 ? "text-emerald-600" : "text-red-600")}>
                                            {beneficio.label}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      ) : (
                        <>
                          <div className="space-y-10">
                            <div className="flex items-center gap-3">
                              <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                              <h3 className="text-[14px] font-bold text-slate-900 uppercase tracking-widest">Informações Funcionais</h3>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-y-10 gap-x-12">
                              <InfoCard label="Matrícula" value={activeReg.numero_matricula} />
                              <InfoCard label="Situação" value={activeReg.situacao_funcional} />
                              <InfoCard label="Salário" value={formatCurrency(activeReg.salario)} />
                              <InfoCard label="Vínculo / Instituidor" value={activeReg.currentInstituidor} />
                              <InfoCard label="Regime" value={activeReg.regime_juridico} />
                              <InfoCard label="Estado (UF)" value={activeReg.uf} />
                            </div>
                          </div>

                          {/* Margens */}
                          {activeInst && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {/* Row 1 */}
                              <MarginCard label="Saldo 70%" value={formatCurrency(activeInst.saldo_70)} type="neutral" />
                              <MarginCard 
                                label={activeTable === 'base_consulta_siape' ? "LÍQUIDA FACULTATIVA GLOBAL" : "MARGEM 35%"} 
                                value={formatCurrency(activeInst.margem_35)} 
                                type={(activeInst.margem_35 || 0) > 0 ? "success" : "danger"}
                                status={(activeInst.margem_35 || 0) > 0 ? "DISPONÍVEL" : "INDISPONÍVEL"}
                                className={activeTable === 'base_consulta_siape' ? "sm:col-span-1 lg:col-span-2" : ""}
                              />
                              {activeTable !== 'base_consulta_siape' && (
                                <MarginCard 
                                  label="SOMA DAS MARGENS LÍQUIDAS" 
                                  value={formatCurrency(
                                    (Number(activeInst.margem_35) || 0) + 
                                    (Number(activeInst.liquida_5) || 0) + 
                                    (Number(activeInst.beneficio_liquida_5) || 0)
                                  )} 
                                  type="neutral" 
                                />
                              )}
                              
                              {/* Row 2 */}
                              <MarginCard label="Bruta 5%" value={formatCurrency(activeInst.bruta_5)} type="neutral" />
                              <MarginCard 
                                 label="Utilizada 5%" 
                                 value={getUtilizadaStatus(activeInst.bruta_5, activeInst.liquida_5)} 
                                 type={getUtilizadaStatus(activeInst.bruta_5, activeInst.liquida_5) === "SIM" ? "danger" : "success"}
                              />
                              <MarginCard 
                                label="Líquida 5%" 
                                value={formatCurrency(activeInst.liquida_5)} 
                                type={getUtilizadaStatus(activeInst.bruta_5, activeInst.liquida_5) === "SIM" ? "danger" : "success"}
                                status={getUtilizadaStatus(activeInst.bruta_5, activeInst.liquida_5) === "SIM" ? "INDISPONÍVEL" : "DISPONÍVEL"}
                              />

                              {/* Row 3 */}
                              <MarginCard label="Benefício Bruta 5%" value={formatCurrency(activeInst.beneficio_bruta_5)} type="neutral" />
                              <MarginCard 
                                 label="Benefício Utilizada 5%" 
                                 value={getUtilizadaStatus(activeInst.beneficio_bruta_5, activeInst.beneficio_liquida_5)} 
                                 type={getUtilizadaStatus(activeInst.beneficio_bruta_5, activeInst.beneficio_liquida_5) === "SIM" ? "danger" : "success"}
                              />
                              <MarginCard 
                                label="Benefício Líquida 5%" 
                                value={formatCurrency(activeInst.beneficio_liquida_5)} 
                                type={getUtilizadaStatus(activeInst.beneficio_bruta_5, activeInst.beneficio_liquida_5) === "SIM" ? "danger" : "success"}
                                status={getUtilizadaStatus(activeInst.beneficio_bruta_5, activeInst.beneficio_liquida_5) === "SIM" ? "INDISPONÍVEL" : "DISPONÍVEL"}
                              />
                            </div>
                          )}
                        </>
                      )}

                      {/* Contratos Section (SIAPE) */}
                      {activeTable === 'base_consulta_siape' && activeInst && activeReg.uf !== 'PI' && (
                        <div className="space-y-10 border-t border-slate-100 pt-8">
                          {/* Contratos de Empréstimo */}
                          {(() => {
                            const contracts = ((activeInst?.itens_credito || activeReg?.itens_credito || []) as Contract[]);
                            const filtered = contracts.filter(c => getContractTypeInfo(c.tipo).category === "EMPRESTIMO");
                            
                            return (
                              <div className="space-y-4">
                                <div className="flex items-center gap-2">
                                  <div className="w-1 h-5 bg-blue-600 rounded-full"></div>
                                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest">Contratos de Empréstimo</h3>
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
                                        <th className="pb-2 pr-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Saldo Est.</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {filtered.length > 0 ? (
                                        filtered.map((contract, cIdx) => (
                                          <LoanRow key={cIdx} loan={{
                                            banco: contract.banco,
                                            orgao: contract.orgao,
                                            contrato: contract.numero_do_contrato,
                                            parcela: contract.parcela,
                                            prazo: contract.prazo,
                                            tipo: contract.tipo
                                          }} />
                                        ))
                                      ) : (
                                        <tr>
                                          <td colSpan={7} className="py-8 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-white rounded-xl border border-dashed border-slate-200">
                                            Nenhum contrato de empréstimo encontrado
                                          </td>
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            );
                          })()}

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-4">
                            {/* Cartão Consignado Section */}
                            {(() => {
                              const contracts = ((activeInst?.itens_credito || activeReg?.itens_credito || []) as Contract[]);
                              const filtered = contracts.filter(c => getContractTypeInfo(c.tipo).category === "CARTAO_CONSIGNADO");
                              
                              return (
                                <div className="space-y-4">
                                  <div className="flex items-center gap-2">
                                    <div className="w-1 h-5 bg-emerald-500 rounded-full"></div>
                                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest">Cartão Consignado</h3>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left border-separate border-spacing-y-2">
                                      <thead>
                                        <tr>
                                          <th className="pb-2 pl-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Banco</th>
                                          <th className="pb-2 pr-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Parcela</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {filtered.length > 0 ? (
                                          filtered.map((card, cIdx) => {
                                            const info = getContractTypeInfo(card.tipo);
                                            const displayedBank = info.bank || card.banco;
                                            
                                            return (
                                              <tr key={cIdx} className="bg-slate-50/50 hover:bg-slate-100/50 transition-colors">
                                                <td className="py-3 pl-4 rounded-l-xl">
                                                  <p className="text-[11px] font-bold text-slate-700 uppercase">{displayedBank}</p>
                                                </td>
                                                <td className="py-3 pr-4 text-right rounded-r-xl">
                                                  <p className="text-[11px] font-black text-slate-900">{formatCurrency(card.parcela)}</p>
                                                </td>
                                              </tr>
                                            );
                                          })
                                        ) : (
                                          <tr>
                                            <td colSpan={2} className="py-8 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-white rounded-xl border border-dashed border-slate-200">
                                              Nenhum cartão consignado encontrado
                                            </td>
                                          </tr>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Cartão Benefício Section */}
                            {(() => {
                              const contracts = ((activeInst?.itens_credito || activeReg?.itens_credito || []) as Contract[]);
                              const filtered = contracts.filter(c => getContractTypeInfo(c.tipo).category === "CARTAO_BENEFICIO");
                              
                              return (
                                <div className="space-y-4">
                                  <div className="flex items-center gap-2">
                                    <div className="w-1 h-5 bg-purple-500 rounded-full"></div>
                                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest">Cartão Benefício</h3>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left border-separate border-spacing-y-2">
                                      <thead>
                                        <tr>
                                          <th className="pb-2 pl-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest">Banco</th>
                                          <th className="pb-2 pr-4 text-[9px] font-bold text-slate-400 uppercase tracking-widest text-right">Parcela</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {filtered.length > 0 ? (
                                          filtered.map((card, cIdx) => {
                                            const info = getContractTypeInfo(card.tipo);
                                            const displayedBank = info.bank || card.banco;
                                            
                                            return (
                                              <tr key={cIdx} className="bg-slate-50/50 hover:bg-slate-100/50 transition-colors">
                                                <td className="py-3 pl-4 rounded-l-xl">
                                                  <p className="text-[11px] font-bold text-slate-700 uppercase">{displayedBank}</p>
                                                </td>
                                                <td className="py-3 pr-4 text-right rounded-r-xl">
                                                  <p className="text-[11px] font-black text-slate-900">{formatCurrency(card.parcela)}</p>
                                                </td>
                                              </tr>
                                            );
                                          })
                                        ) : (
                                          <tr>
                                            <td colSpan={2} className="py-8 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-white rounded-xl border border-dashed border-slate-200">
                                              Nenhum cartão benefício encontrado
                                            </td>
                                          </tr>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
