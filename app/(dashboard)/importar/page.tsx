"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Header } from "@/components/layout/header"
import { 
  Upload, 
  FileText, 
  Users, 
  Search, 
  CheckCircle2, 
  Info,
  ChevronLeft,
  ChevronRight,
  XCircle,
  AlertCircle,
  Loader2
} from "lucide-react"
import { cn, normalizeText, withRetry } from "@/lib/utils"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import Papa from "papaparse"

interface Batch {
  id: string;
  descricao: string;
  created_at: string;
  total_linhas: string;
  status: "COMPLETED" | "FAILED" | "PROCESSING" | "CANCELLED";
  tipo: string;
  progresso?: number;
  erro?: string;
}

import { useAuth } from "@/context/auth-context"

const normalizeHeaderKey = (key: string): string => {
  return normalizeText(key)
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase();
};

const getRequiredHeadersKeysForType = (type: string): string[][] => {
  if (type === "SIAPE") {
    return [["cpf"], ["matricula"], ["orgao"], ["situacaofuncional"]];
  }
  if (type === "CONTRATOS") {
    return [["cpf"], ["numerodocontrato", "numcontrato", "contrato"], ["banco"], ["parcela"], ["orgao"]];
  }
  if (type === "GOVERNO_SP") {
    return [["cpf"], ["identificacao"], ["lotacao"], ["orgao"], ["tipovinculo", "vinculo"]];
  }
  if (type === "PREFEITURA_SP") {
    return [["cpf"], ["identificacao"], ["lotacao"], ["orgao"], ["tipovinculo", "vinculo"]];
  }
  if (type === "GOVERNO_PI") {
    return [["cpf"], ["matricula"], ["orgao"], ["margemdisponivelemprestimo", "margemdisponivel", "margememprestimo", "margememprestimoconsignado"]];
  }
  if (type === "GOVERNO_MA") {
    return [["cpf"], ["matricula"], ["orgao"], ["margememprestimoconsignado", "margemdisponivelemprestimo", "margememprestimo", "margemdisponivel"]];
  }
  if (type === "GOVERNO_RR") {
    return [["cpf"], ["matricula"], ["origem"], ["regimecontratacao", "regime"]];
  }
  if (type === "GOVERNO_RJ") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "PREFEITURA_SANTO_ANDRE") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "PREFEITURA_PONTA_GROSSA") {
    return [["cpf"], ["nome"], ["matricula"]];
  }
  if (type === "PREFEITURA_FOZ_DO_IGUACU") {
    return [["cpf"], ["nome"], ["matricula"]];
  }
  if (type === "AMAZON_PREV") {
    return [["cpf"], ["nome"], ["matricula"]];
  }
  if (type === "PREFEITURA_CONTAGEM") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "GOVERNO_MG") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "GOVERNO_MS") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "PREFEITURA_NATAL") {
    return [["cpf"], ["nome"], ["matricula"], ["orgao"]];
  }
  if (type === "PREFEITURA_PORTO_VELHO") {
    return [["cpf"], ["nome"], ["matricula"], ["vinculo"]];
  }
  if (type === "GOVERNO_BA") {
    return [["cpf"], ["nome"], ["matricula"]];
  }
  if (type === "GOVERNO_AM") {
    return [["cpf"], ["nome"], ["matricula"]];
  }
  if (type === "GOVERNO_CE") {
    return [["cpf"], ["nome"], ["orgao"]];
  }
  if (type === "GOVERNO_RO") {
    return [["cpf"], ["nome"]];
  }
  return [];
};

const checkRequiredHeaders = (actualHeaders: string[], type: string): boolean => {
  const normActual = actualHeaders.map(h => normalizeHeaderKey(h));
  const expectedAlternatives = getRequiredHeadersKeysForType(type);
  
  for (const alternatives of expectedAlternatives) {
    const hasAny = alternatives.some(alt => normActual.includes(alt));
    if (!hasAny) {
      console.warn(`[VALIDAÇÃO] Falta de cabeçalho compatível com:`, alternatives);
      return false;
    }
  }
  return true;
};



export default function ImportBatchPage() {
  const router = useRouter()
  const { canAccessAdminAreas, isLoading: authLoading } = useAuth()
  const [batchList, setBatchList] = useState<Batch[]>([]);
  const [totalBaseSiape, setTotalBaseSiape] = useState(0);
  const [totalBaseGovSP, setTotalBaseGovSP] = useState(0);
  const [totalBasePMSP, setTotalBasePMSP] = useState(0);
  const [totalBaseGovPI, setTotalBaseGovPI] = useState(0);
  const [totalBaseGovMA, setTotalBaseGovMA] = useState(0);
  const [totalBaseGovRR, setTotalBaseGovRR] = useState(0);
  const [totalBaseGovRJ, setTotalBaseGovRJ] = useState(0);
  const [totalBasePrefSa, setTotalBasePrefSa] = useState(0);
  const [totalBasePrefContagem, setTotalBasePrefContagem] = useState(0);
  const [totalBaseGovMG, setTotalBaseGovMG] = useState(0);
  const [totalBaseGovMS, setTotalBaseGovMS] = useState(0);
  const [totalBasePrefNatal, setTotalBasePrefNatal] = useState(0);
  const [totalBasePrefPortoVelho, setTotalBasePrefPortoVelho] = useState(0);
  const [totalBaseGovBA, setTotalBaseGovBA] = useState(0);
  const [totalBaseGovAM, setTotalBaseGovAM] = useState(0);
  const [totalBaseGovCE, setTotalBaseGovCE] = useState(0);
  const [totalBaseGovRO, setTotalBaseGovRO] = useState(0);
  const [totalBasePrefPontaGrossa, setTotalBasePrefPontaGrossa] = useState(0);
  const [totalBasePrefFozDoIguacu, setTotalBasePrefFozDoIguacu] = useState(0);
  const [totalBaseAmazonPrev, setTotalBaseAmazonPrev] = useState(0);
  const [isRefreshingTotal, setIsRefreshingTotal] = useState(false);
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  const [description, setDescription] = useState("");
  const [type, setType] = useState("SIAPE");
  const [modelSearch, setModelSearch] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [cleaningLog, setCleaningLog] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const missingLoteTrackingTablesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!authLoading && !canAccessAdminAreas) {
      router.replace('/')
    }
  }, [authLoading, canAccessAdminAreas, router])

  const fetchBatches = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        console.warn("Sem sessão ativa para buscar lotes.");
        return;
      }

      const { data, error } = await withRetry(async () => {
        return await supabase
          .from('lotes')
          .select('*')
          .order('created_at', { ascending: false });
      });
      
      if (error) {
        console.warn("Erro ao buscar lotes:", error);
        return;
      }
      setBatchList((data as Batch[]) || []);
    } catch (err: unknown) {
      console.warn("Erro ao buscar lotes (retry failed):", err);
    }
  }, []);

  const fetchTotalBase = useCallback(async () => {
    if (!isSupabaseConfigured) {
      console.warn("Supabase is not configured. Total base count will remain 0.");
      return;
    }

    setIsRefreshingTotal(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        console.warn("Estado da Sessão (fetchTotalBase): Não logado");
        setIsRefreshingTotal(false);
        return;
      }

      console.log("Estado da Sessão (fetchTotalBase):", `Logado como ${session.user.email}`);
      console.log("Token JWT (Tamanho):", session.access_token.length);

      const [siapeRes, govSPRes, pmspRes, govPIRes, govMARes, govRRRes, govRJRes, prefSaRes, prefContagemRes, govMGRes, govMSRes, prefNatalRes, prefPortoVelhoRes, govBARes, govAMRes, govCERes, govRORes, prefPontaGrossaRes, prefFozDoIguacuRes, amazonPrevRes] = await Promise.all([
        withRetry(async () => {
          return await supabase
            .from('clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_sp_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_sp_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_pi_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_ma_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_rr_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_rj_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_santo_andre_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_contagem_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_mg_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_ms_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_natal_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_porto_velho_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_ba_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_am_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_ce_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('governo_ro_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_ponta_grossa_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('prefeitura_foz_do_iguacu_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null })),
        withRetry(async () => {
          return await supabase
            .from('amazon_prev_clientes')
            .select('*', { count: 'exact', head: true });
        }).catch(() => ({ count: 0, error: null }))
      ]);
      
      if (siapeRes.error) {
        console.warn("Aviso Supabase (Total SIAPE):", siapeRes.error.message);
      }
      if (govSPRes.error) {
        console.warn("Aviso Supabase (Total GOV SP):", govSPRes.error.message);
      }
      if (pmspRes.error) {
        console.warn("Aviso Supabase (Total PMSP):", pmspRes.error.message);
      }
      if (govPIRes.error) {
        console.warn("Aviso Supabase (Total GOV PI):", govPIRes.error.message);
      }
      if (govMARes.error) {
        console.warn("Aviso Supabase (Total GOV MA):", govMARes.error.message);
      }
      if (govRRRes.error) {
        console.warn("Aviso Supabase (Total GOV RR):", govRRRes.error.message);
      }
      if (govRJRes.error) {
        console.warn("Aviso Supabase (Total GOV RJ):", govRJRes.error.message);
      }
      if (prefSaRes.error) {
        console.warn("Aviso Supabase (Total PREF SA):", prefSaRes.error.message);
      }
      if (prefContagemRes.error) {
        console.warn("Aviso Supabase (Total PREF CONTAGEM):", prefContagemRes.error.message);
      }
      if (govMGRes.error) {
        console.warn("Aviso Supabase (Total GOV MG):", govMGRes.error.message);
      }
      if (govMSRes.error) {
        console.warn("Aviso Supabase (Total GOV MS):", govMSRes.error.message);
      }
      if (prefNatalRes.error) {
        console.warn("Aviso Supabase (Total PREF NATAL):", prefNatalRes.error.message);
      }
      if (prefPortoVelhoRes.error) {
        console.warn("Aviso Supabase (Total PREF PORTO VELHO):", prefPortoVelhoRes.error.message);
      }
      if (govBARes.error) {
        console.warn("Aviso Supabase (Total GOV BA):", govBARes.error.message);
      }
      if (govAMRes.error) {
        console.warn("Aviso Supabase (Total GOV AM):", govAMRes.error.message);
      }
      if (govCERes.error) {
        console.warn("Aviso Supabase (Total GOV CE):", govCERes.error.message);
      }
      if (govRORes.error) {
        console.warn("Aviso Supabase (Total GOV RO):", govRORes.error.message);
      }

      setTotalBaseSiape(siapeRes.count || 0);
      setTotalBaseGovSP(govSPRes.count || 0);
      setTotalBasePMSP(pmspRes.count || 0);
      setTotalBaseGovPI(govPIRes.count || 0);
      setTotalBaseGovMA(govMARes.count || 0);
      setTotalBaseGovRR(govRRRes.count || 0);
      setTotalBaseGovRJ(govRJRes.count || 0);
      setTotalBasePrefSa(prefSaRes.count || 0);
      setTotalBasePrefContagem(prefContagemRes.count || 0);
      setTotalBaseGovMG(govMGRes.count || 0);
      setTotalBaseGovMS(govMSRes.count || 0);
      setTotalBasePrefNatal(prefNatalRes.count || 0);
      setTotalBasePrefPortoVelho(prefPortoVelhoRes.count || 0);
      setTotalBaseGovBA(govBARes.count || 0);
      setTotalBaseGovAM(govAMRes.count || 0);
      setTotalBaseGovCE(govCERes.count || 0);
      setTotalBaseGovRO(govRORes.count || 0);
      setTotalBasePrefPontaGrossa(prefPontaGrossaRes.count || 0);
      setTotalBasePrefFozDoIguacu(prefFozDoIguacuRes.count || 0);
      setTotalBaseAmazonPrev(amazonPrevRes.count || 0);
    } catch (err: unknown) {
      const error = err as Error;
      console.warn("Aviso inesperado ao buscar total da base:", error?.message || error);
    } finally {
      setIsRefreshingTotal(false);
    }
  }, []);

  const handleRefreshTotal = () => {
    fetchTotalBase();
  };

  useEffect(() => {
    if (!authLoading && canAccessAdminAreas) {
      fetchTotalBase();
      fetchBatches();
    }
  }, [fetchTotalBase, fetchBatches, authLoading, canAccessAdminAreas]);

  // Pagination Logic
  const totalPages = Math.ceil(batchList.length / itemsPerPage);
  const paginatedBatchList = batchList.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const normalizeCPF = (cpf: string) => {
    if (!cpf) return "";
    const clean = cpf.replace(/\D/g, "");
    return clean.padStart(11, "0");
  };

  const normalizeMoney = (value: string | number | null | undefined) => {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    if (typeof value === 'number') return value;
    
    // Remove R$, spaces, and handle brazilian format
    let clean = String(value).replace(/R\$/g, "").replace(/\s/g, "");
    
    // If it has a comma and a dot, it's likely 1.000,00
    if (clean.includes(",") && clean.includes(".")) {
      clean = clean.replace(/\./g, "").replace(",", ".");
    } else if (clean.includes(",")) {
      // If it only has a comma, it's 1000,00
      clean = clean.replace(",", ".");
    }
    
    const num = parseFloat(clean);
    return isNaN(num) ? null : num;
  };

  const normalizePhone = (phone: string) => {
    if (!phone) return null;
    const clean = phone.replace(/\D/g, "");
    if (clean.length >= 10 && clean.length <= 11) return clean;
    return clean || null;
  };

  const normalizeRowKeys = (row: Record<string, string | undefined>): Record<string, string | undefined> => {
    const normalized: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(row)) {
      if (key === null || key === undefined) continue;
      const normKey = String(key)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "")
        .trim();
      normalized[normKey] = value;
    }
    return normalized;
  };

  const normalizeDate = (date: string | null | undefined) => {
    if (!date) return null;
    const trimmed = String(date).trim();
    if (!trimmed) return null;

    // Reject error strings from Excel / spreadsheets (e.g. #N/DISP, #N/A, #VALUE!, N/I, NULL)
    const upper = trimmed.toUpperCase();
    if (upper.includes("#") || upper.includes("DISP") || upper.includes("N/A") || upper.includes("NULL") || upper.includes("UNDEFINED") || upper.includes("NAO") || upper.includes("NÃO")) {
      return null;
    }

    // Handle ISO date strings (e.g. 2024-05-10T00:00:00.000Z)
    if (trimmed.includes("T")) {
      const datePart = trimmed.split("T")[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        return datePart;
      }
    }

    // Handle DD/MM/YYYY or DD/MM/YY or DD-MM-YYYY or YYYY-MM-DD
    const parts = trimmed.split(/[/-]/);
    if (parts.length === 3) {
      const p0 = parts[0].trim();
      const p1 = parts[1].trim();
      const p2 = parts[2].trim();

      // Check if all parts are numbers
      const num0 = parseInt(p0, 10);
      const num1 = parseInt(p1, 10);
      const num2 = parseInt(p2, 10);

      if (isNaN(num0) || isNaN(num1) || isNaN(num2)) {
        return null;
      }

      // If it's already YYYY-MM-DD
      if (p0.length === 4 && num0 >= 1900 && num0 <= 2100 && num1 >= 1 && num1 <= 12 && num2 >= 1 && num2 <= 31) {
        return `${p0}-${String(num1).padStart(2, '0')}-${String(num2).padStart(2, '0')}`;
      }

      // If it's DD/MM/YYYY or DD/MM/YY
      let year = num2;
      if (p2.length === 2) {
        year = year > 30 ? 1900 + year : 2000 + year;
      }

      const day = num0;
      const month = num1;

      if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }

    return null;
  };

  /**
   * Helper to fetch data in batches to avoid URL length limits with .in()
   */
  async function fetchInBatches<T>(
    table: string,
    column: string,
    values: (string | number)[],
    batchSize = 100
  ): Promise<T[]> {
    const results: T[] = [];
    for (let i = 0; i < values.length; i += batchSize) {
      const batch = values.slice(i, i + batchSize);
      const { data, error } = await withRetry(async () => {
        return await supabase
          .from(table)
          .select('*')
          .in(column, batch);
      });
      if (error) throw error;
      if (data) results.push(...data);
    }
    return results;
  }

  /**
   * Helper to delete data in batches to avoid URL length limits with .in()
   */
  async function deleteInBatches(
    table: string,
    column: string,
    values: (string | number)[],
    batchSize = 100
  ): Promise<void> {
    for (let i = 0; i < values.length; i += batchSize) {
      const batch = values.slice(i, i + batchSize);
      const { error } = await withRetry(async () => {
        return await supabase
          .from(table)
          .delete()
          .in(column, batch);
      });
      if (error) throw error;
    }
  }

  const isMissingLoteTrackingColumnError = (err: unknown): boolean => {
    const msg = ((err as { message?: string })?.message || String(err || "")).toLowerCase();
    if (!msg.includes("ultima_atualizacao_lote")) return false;
    return msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("column");
  };

  const hasClientPhoneChanged = (
    dbClient: Record<string, unknown> | undefined,
    nextRow: Record<string, unknown>
  ): boolean => {
    if (!dbClient) return false;
    const normDigits = (v: unknown) => (v ? String(v).replace(/\D/g, "") : "");
    const fields = ["telefone_1", "telefone_2", "telefone_3"] as const;
    return fields.some((f) => {
      const nextVal = normDigits(nextRow[f]);
      if (!nextVal) return false;
      return nextVal !== normDigits(dbClient[f]);
    });
  };

  const hasMarginValuesChanged = (
    existingRecord: Record<string, unknown> | undefined,
    nextRecord: Record<string, unknown>,
    keys: string[]
  ): boolean => {
    const normNum = (v: unknown): number => {
      if (v === null || v === undefined || String(v).trim() === "") return 0;
      const n = Number(v);
      return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
    };
    if (!existingRecord) {
      return keys.some((k) => normNum(nextRecord[k]) !== 0);
    }
    return keys.some((k) => normNum(existingRecord[k]) !== normNum(nextRecord[k]));
  };

  const applyClientLoteTracking = (
    clientTable: string,
    row: Record<string, unknown>,
    dbClient: Record<string, unknown> | undefined,
    nowIso: string
  ): "NOVO_CLIENTE" | "TELEFONE" | null => {
    if (missingLoteTrackingTablesRef.current.has(clientTable)) return null;
    if (!dbClient) {
      row.ultima_atualizacao_lote_em = nowIso;
      row.ultima_atualizacao_lote_tipo = "NOVO_CLIENTE";
      return "NOVO_CLIENTE";
    }
    if (hasClientPhoneChanged(dbClient, row)) {
      row.ultima_atualizacao_lote_em = nowIso;
      row.ultima_atualizacao_lote_tipo = "TELEFONE";
      return "TELEFONE";
    }
    row.ultima_atualizacao_lote_em = (dbClient.ultima_atualizacao_lote_em as string | null | undefined) ?? null;
    row.ultima_atualizacao_lote_tipo = (dbClient.ultima_atualizacao_lote_tipo as string | null | undefined) ?? null;
    return null;
  };

  const stripLoteTrackingCols = (rows: Record<string, unknown>[]) =>
    rows.map(({ ultima_atualizacao_lote_em: _e, ultima_atualizacao_lote_tipo: _t, ...rest }) => rest);

  const upsertClientsWithTracking = async (
    clientTable: string,
    rows: Record<string, unknown>[],
    onConflict: string,
    selectCols?: string
  ) => {
    const sendRows = missingLoteTrackingTablesRef.current.has(clientTable)
      ? stripLoteTrackingCols(rows)
      : rows;

    const execUpsert = async (payload: Record<string, unknown>[]) =>
      await withRetry(async () => {
        const query = supabase.from(clientTable).upsert(payload, { onConflict });
        return selectCols ? await query.select(selectCols) : await query;
      });

    const res = await execUpsert(sendRows);
    if (res.error && isMissingLoteTrackingColumnError(res.error)) {
      missingLoteTrackingTablesRef.current.add(clientTable);
      return await execUpsert(stripLoteTrackingCols(rows));
    }
    return res;
  };

  const markMarginUpdatesBatch = async (
    clientTable: string,
    idColumn: "id" | "cpf",
    marginChangedKeys: Set<string>,
    phoneChangedKeys: Set<string>,
    newClientKeys: Set<string>,
    nowIso: string
  ) => {
    if (missingLoteTrackingTablesRef.current.has(clientTable) || marginChangedKeys.size === 0) return;

    const bothKeys: string[] = [];
    const marginOnlyKeys: string[] = [];

    for (const key of marginChangedKeys) {
      if (newClientKeys.has(key)) continue;
      if (phoneChangedKeys.has(key)) {
        bothKeys.push(key);
      } else {
        marginOnlyKeys.push(key);
      }
    }

    const updateGroup = async (keys: string[], tipo: "MARGEM" | "MARGEM_TELEFONE") => {
      for (let i = 0; i < keys.length; i += 100) {
        const batch = keys.slice(i, i + 100);
        const { error } = await withRetry(async () =>
          await supabase
            .from(clientTable)
            .update({
              ultima_atualizacao_lote_em: nowIso,
              ultima_atualizacao_lote_tipo: tipo,
            })
            .in(idColumn, batch)
        );
        if (error) {
          if (isMissingLoteTrackingColumnError(error)) {
            missingLoteTrackingTablesRef.current.add(clientTable);
            return;
          }
          console.warn(`[LOTE TRACKING] Aviso ao atualizar margem em ${clientTable}:`, error.message);
        }
      }
    };

    if (bothKeys.length > 0) await updateGroup(bothKeys, "MARGEM_TELEFONE");
    if (marginOnlyKeys.length > 0 && !missingLoteTrackingTablesRef.current.has(clientTable)) {
      await updateGroup(marginOnlyKeys, "MARGEM");
    }
  };

  const processSiapeChunk = async (results: Record<string, string | undefined>[]) => {
    const cpfs = results.map(r => normalizeCPF(r.cpf || "")).filter(Boolean);
    if (cpfs.length === 0) return;

    // Fetch existing data to apply merge rules in batches to avoid URL length limits
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('clientes', 'cpf', cpfs);
    const existingRegsRaw = await fetchInBatches<Record<string, unknown>>('matriculas', 'cliente_cpf', cpfs);

    const existingClients = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));
    const existingRegs = new Map(existingRegsRaw.map(r => [`${r.cliente_cpf}_${r.numero_matricula}`, r]));

    const clientsToUpsertMap = new Map<string, Record<string, unknown>>();
    const registrationsToUpsertMap = new Map<string, Record<string, unknown>>();
    
    for (const row of results) {
      const cpf = normalizeCPF(row.cpf || "");
      if (!cpf) continue;

      const existingClient = existingClients.get(cpf);
      const regNum = row.matricula || '0';
      const existingReg = existingRegs.get(`${cpf}_${regNum}`);

      // Rule 1.5 & 1.7: Update personal data (Don't overwrite with null unless exception)
      const currentClientInMap = clientsToUpsertMap.get(cpf);
      const clientUpdate: Record<string, unknown> = { 
        cpf,
        nome: (currentClientInMap?.nome as string) ?? (existingClient?.nome as string) ?? 'NAO INFORMADO',
        data_nascimento: (currentClientInMap?.data_nascimento as string) ?? (existingClient?.data_nascimento as string) ?? null,
        telefone_1: (currentClientInMap?.telefone_1 as string) ?? (existingClient?.telefone_1 as string) ?? null,
        telefone_2: (currentClientInMap?.telefone_2 as string) ?? (existingClient?.telefone_2 as string) ?? null,
        telefone_3: (currentClientInMap?.telefone_3 as string) ?? (existingClient?.telefone_3 as string) ?? null,
        updated_at: new Date().toISOString()
      };
      
      const newName = normalizeText(row.nome || "");
      if (newName) clientUpdate.nome = newName;

      const birthDate = normalizeDate(row.data_de_nascimento || "");
      if (birthDate) clientUpdate.data_nascimento = birthDate;

      const p1 = normalizePhone(row.telefone_1 || "");
      if (p1) clientUpdate.telefone_1 = p1;

      const p2 = normalizePhone(row.telefone_2 || "");
      if (p2) clientUpdate.telefone_2 = p2;

      const p3 = normalizePhone(row.telefone_3 || "");
      if (p3) clientUpdate.telefone_3 = p3;
      
      clientsToUpsertMap.set(cpf, clientUpdate);

      // Rule: Update registration data ONLY if 'matricula' is present in the row
      if (row.matricula) {
        const currentRegInMap = registrationsToUpsertMap.get(`${cpf}_${regNum}`);
        const regUpdate: Record<string, unknown> = {
          cliente_cpf: cpf,
          numero_matricula: regNum,
          orgao: (currentRegInMap?.orgao as string) ?? (existingReg?.orgao as string) ?? null,
          situacao_funcional: (currentRegInMap?.situacao_funcional as string) ?? (existingReg?.situacao_funcional as string) ?? null,
          salario: (currentRegInMap?.salario as number) ?? (existingReg?.salario as number) ?? null,
          regime_juridico: (currentRegInMap?.regime_juridico as string) ?? (existingReg?.regime_juridico as string) ?? null,
          uf: (currentRegInMap?.uf as string) ?? (existingReg?.uf as string) ?? null,
          updated_at: new Date().toISOString()
        };

        const orgao = normalizeText(row.orgao || "");
        if (orgao) regUpdate.orgao = orgao;

        const sitFunc = normalizeText(row.situacao_funcional || "");
        if (sitFunc) regUpdate.situacao_funcional = sitFunc;

        const salary = normalizeMoney(row.salario);
        if (salary !== null) regUpdate.salario = salary;

        const regime = normalizeText(row.regime_juridico || "");
        if (regime) regUpdate.regime_juridico = regime;

        const uf = normalizeText(row.uf || "");
        if (uf) regUpdate.uf = uf;

        registrationsToUpsertMap.set(`${cpf}_${regNum}`, regUpdate);
      }
    }

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientsToUpsert = Array.from(clientsToUpsertMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('clientes', row, existingClients.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const registrationsToUpsert = Array.from(registrationsToUpsertMap.values());

    if (clientsToUpsert.length > 0) {
      const { error: clientError } = await upsertClientsWithTracking('clientes', clientsToUpsert, 'cpf');
      if (clientError) throw new Error(`Erro ao salvar clientes: ${clientError.message}`);
    }

    if (registrationsToUpsert.length > 0) {
      const existingRegIds = existingRegsRaw.map(r => r.id as string).filter(Boolean);
      const existingInstRaw = (!missingLoteTrackingTablesRef.current.has('clientes') && existingRegIds.length > 0)
        ? await fetchInBatches<Record<string, unknown>>('instituidores', 'matricula_id', existingRegIds)
        : [];
      const existingInstMap = new Map(existingInstRaw.map(i => [`${i.matricula_id}_${normalizeText((i.nome as string) || "")}`, i]));

      const { data: regData, error: regError } = await withRetry(async () => {
        return await supabase
          .from('matriculas')
          .upsert(registrationsToUpsert, { onConflict: 'cliente_cpf, numero_matricula' })
          .select('id, cliente_cpf, numero_matricula, situacao_funcional');
      });

      if (regError) throw new Error(`Erro ao salvar matrículas: ${regError.message}`);

      // Rule 1.2: Handle Instituidores and Margins
      const instituidoresToUpsertMap = new Map<string, Record<string, unknown>>();
      const instToClientCpf = new Map<string, string>();
      
      for (const reg of regData || []) {
        const matchingRows = results.filter(r => 
          normalizeCPF(r.cpf || "") === reg.cliente_cpf && 
          (r.matricula || '0') === reg.numero_matricula
        );

        for (const row of matchingRows) {
          // Rule: Margins only update if matricula and (if pension) instituidor are present
          if (!row.matricula) continue;
          
          const isPension = reg.situacao_funcional === 'BENEFICIARIO PENSAO';
          
          // Rule: If pension, use instituidor. If not, use orgao (New Rule).
          const instName = isPension ? normalizeText(row.instituidor || "") : normalizeText(row.orgao || "");
          
          if (!instName) continue;
          
          const instUpdate: Record<string, unknown> = {
            matricula_id: reg.id,
            nome: instName,
            updated_at: new Date().toISOString()
          };

          // Rule 1.7: Margins and Balances CAN and SHOULD be overwritten by null/empty in SIAPE
          instUpdate.saldo_70 = normalizeMoney(row["saldo_70%"] ?? row.saldo_70);
          instUpdate.margem_35 = normalizeMoney(row["margem_35%"] ?? row.margem_35);
          instUpdate.bruta_5 = normalizeMoney(row["bruta_5%"] ?? row.bruta_5);
          instUpdate.utilizada_5 = normalizeMoney(row["utilizada_5%"] ?? row.utilizada_5);
          instUpdate.liquida_5 = normalizeMoney(row["liquida_5%"] ?? row.liquida_5);
          instUpdate.beneficio_bruta_5 = normalizeMoney(row["beneficio_bruta_5%"] ?? row.beneficio_bruta_5);
          instUpdate.beneficio_utilizada_5 = normalizeMoney(row["beneficio_utilizada_5%"] ?? row.beneficio_utilizada_5);
          instUpdate.beneficio_liquida_5 = normalizeMoney(row["beneficio_liquida_5%"] ?? row.beneficio_liquida_5);

          const instKey = `${reg.id}_${instName}`;
          instituidoresToUpsertMap.set(instKey, instUpdate);
          instToClientCpf.set(instKey, reg.cliente_cpf);
        }
      }

      const instituidoresToUpsert = Array.from(instituidoresToUpsertMap.values());
      if (instituidoresToUpsert.length > 0) {
        const { error: instError } = await withRetry(async () => {
          return await supabase.from('instituidores').upsert(instituidoresToUpsert, { onConflict: 'matricula_id, nome' });
        });
        if (instError) throw new Error(`Erro ao salvar instituidores: ${instError.message}`);

        const marginChangedCpfs = new Set<string>();
        const siapeMarginKeys = ['saldo_70', 'margem_35', 'bruta_5', 'utilizada_5', 'liquida_5', 'beneficio_bruta_5', 'beneficio_utilizada_5', 'beneficio_liquida_5'];
        for (const [instKey, instUpdate] of instituidoresToUpsertMap.entries()) {
          const clientCpf = instToClientCpf.get(instKey);
          if (!clientCpf || newClientCpfs.has(clientCpf)) continue;
          if (hasMarginValuesChanged(existingInstMap.get(instKey), instUpdate, siapeMarginKeys)) {
            marginChangedCpfs.add(clientCpf);
          }
        }
        await markMarginUpdatesBatch('clientes', 'cpf', marginChangedCpfs, phoneChangedCpfs, newClientCpfs, loteNowIso);
      }
    }
  };

  const processContratosChunk = async (results: Record<string, string | undefined>[]) => {
    const cpfs = results.map(r => normalizeCPF(r.cpf || "")).filter(Boolean);
    if (cpfs.length === 0) {
      console.warn("Nenhum CPF válido encontrado no chunk de Contratos.");
      return;
    }

    console.log(`[CONTRATOS] Processando chunk: ${results.length} linhas, ${cpfs.length} CPFs.`);

    // Fetch existing data to apply merge rules in batches to avoid URL length limits
      const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('clientes', 'cpf', cpfs);
    const existingRegsRaw = await fetchInBatches<Record<string, unknown>>('matriculas', 'cliente_cpf', cpfs);

    const existingClients = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));
    const existingRegs = new Map(existingRegsRaw.map(r => [`${r.cliente_cpf}_${r.numero_matricula}`, r]));

    const clientsToUpsertMap = new Map<string, Record<string, unknown>>();
    const registrationsToUpsertMap = new Map<string, Record<string, unknown>>();
    
    for (const row of results) {
      const cpf = normalizeCPF(row.cpf);
      if (!cpf) continue;

      const regNum = row.matricula || '0';
      const existingClient = existingClients.get(cpf);
      const existingReg = existingRegs.get(`${cpf}_${regNum}`);
      
      // Rule: Contratos import modifies personal data (nome, data_nascimento, telefones)
      // but ONLY if the current value is empty or 'NAO INFORMADO'
      const newName = normalizeText(row.nome);
      const newBirthDate = normalizeDate(row.data_de_nascimento);
      const newP1 = normalizePhone(row.telefone_1);
      const newP2 = normalizePhone(row.telefone_2);
      const newP3 = normalizePhone(row.telefone_3);
      
      const currentClientInMap = clientsToUpsertMap.get(cpf);
      
      if (!existingClient) {
        // Create new client if doesn't exist
        if (!currentClientInMap) {
          clientsToUpsertMap.set(cpf, {
            cpf,
            nome: newName || 'NAO INFORMADO',
            data_nascimento: newBirthDate || null,
            telefone_1: newP1 || null,
            telefone_2: newP2 || null,
            telefone_3: newP3 || null,
            updated_at: new Date().toISOString()
          });
        }
      } else {
        // Update existing client fields ONLY if they are empty or 'NAO INFORMADO'
        const clientUpdate: Record<string, unknown> = { 
          cpf,
          updated_at: new Date().toISOString() 
        };
        let hasUpdate = false;

        const currentName = currentClientInMap?.nome ?? (existingClient as Record<string, unknown>)?.nome as string | undefined;
        if (newName && (!currentName || currentName === 'NAO INFORMADO')) {
          clientUpdate.nome = newName;
          hasUpdate = true;
        }

        const currentBirth = currentClientInMap?.data_nascimento ?? (existingClient as Record<string, unknown>)?.data_nascimento as string | undefined;
        if (newBirthDate && !currentBirth) {
          clientUpdate.data_nascimento = newBirthDate;
          hasUpdate = true;
        }

        const currentP1 = currentClientInMap?.telefone_1 ?? (existingClient as Record<string, unknown>)?.telefone_1 as string | undefined;
        if (newP1 && !currentP1) {
          clientUpdate.telefone_1 = newP1;
          hasUpdate = true;
        }

        const currentP2 = currentClientInMap?.telefone_2 ?? (existingClient as Record<string, unknown>)?.telefone_2 as string | undefined;
        if (newP2 && !currentP2) {
          clientUpdate.telefone_2 = newP2;
          hasUpdate = true;
        }

        const currentP3 = currentClientInMap?.telefone_3 ?? (existingClient as Record<string, unknown>)?.telefone_3 as string | undefined;
        if (newP3 && !currentP3) {
          clientUpdate.telefone_3 = newP3;
          hasUpdate = true;
        }

        if (hasUpdate) {
          clientsToUpsertMap.set(cpf, {
            ...(currentClientInMap || (existingClient as Record<string, unknown>)),
            ...clientUpdate
          });
        }
      }

      // Rule: Only create registration if it exists in the row and doesn't exist in DB.
      // Rule 1.9: UF from CONTRATOS updates matricula UF if present
      const newUf = normalizeText(row.uf || "");

      if (row.matricula) {
        const regKey = `${cpf}_${regNum}`;
        const currentRegInMap = registrationsToUpsertMap.get(regKey);
        
        if (!existingReg && !currentRegInMap) {
          registrationsToUpsertMap.set(regKey, {
            cliente_cpf: cpf,
            numero_matricula: regNum,
            uf: newUf || null,
            updated_at: new Date().toISOString()
          });
        } else if (newUf) {
          // If it exists, update UF only if newUf is present (Rule 1.9)
          const baseReg = currentRegInMap || (existingReg as Record<string, unknown>);
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { id: _id, ...regWithoutId } = baseReg;
          registrationsToUpsertMap.set(regKey, {
            ...regWithoutId,
            uf: newUf,
            updated_at: new Date().toISOString()
          });
        }
      }
    }

    const loteNowIso = new Date().toISOString();
    const clientsToUpsert = Array.from(clientsToUpsertMap.values()).map((row) => {
      applyClientLoteTracking('clientes', row, existingClients.get(row.cpf as string), loteNowIso);
      return row;
    });
    const registrationsToUpsert = Array.from(registrationsToUpsertMap.values());

    if (clientsToUpsert.length > 0) {
      console.log(`[CONTRATOS] Upserting ${clientsToUpsert.length} clients...`);
      const { error: clientError } = await upsertClientsWithTracking('clientes', clientsToUpsert, 'cpf');
      if (clientError) console.error("[CONTRATOS] Erro clientes:", clientError);
    }

    let regData: { id: string, cliente_cpf: string, numero_matricula: string }[] = [];
    if (registrationsToUpsert.length > 0) {
      console.log(`[CONTRATOS] Upserting ${registrationsToUpsert.length} registrations...`);
      const { data, error: regError } = await withRetry(async () => {
        return await supabase
          .from('matriculas')
          .upsert(registrationsToUpsert, { onConflict: 'cliente_cpf, numero_matricula' })
          .select('id, cliente_cpf, numero_matricula');
      });

      if (regError) {
        console.error("[CONTRATOS] Erro registrations:", regError);
        throw new Error(`Erro ao salvar matrículas (Contratos): ${regError.message}`);
      }
      regData = (data as { id: string, cliente_cpf: string, numero_matricula: string }[]) || [];
    }

    // Create a complete map of registration IDs (existing + newly upserted)
    const regMap = new Map<string, string>();
    // First, populate with existing ones
    existingRegs?.forEach(r => {
      regMap.set(`${r.cliente_cpf}_${r.numero_matricula}`, r.id as string);
    });
    // Then, overwrite/add with newly upserted ones (to get IDs of new ones or updated ones)
    regData.forEach(r => {
      regMap.set(`${r.cliente_cpf}_${r.numero_matricula}`, r.id);
    });

    if (regMap.size === 0) {
      console.warn("[CONTRATOS] Nenhuma matrícula encontrada ou criada.");
      return;
    }

    // Rule 1.7: Contracts fields CAN be overwritten by null/empty
    // Fetch existing instituidores to preserve margins
    const regIds = Array.from(regMap.values());
    const existingInstituidoresRaw = await fetchInBatches<Record<string, unknown>>('instituidores', 'matricula_id', regIds);
    // Use normalizeText for the key to ensure consistency with NULL/empty strings
    const existingInstituidores = new Map(existingInstituidoresRaw.map(i => [`${i.matricula_id}_${normalizeText(i.nome as string)}`, i]));

    const instituidoresToUpsertMap = new Map<string, Record<string, unknown>>();
    for (const row of results) {
      const cpf = normalizeCPF(row.cpf || "");
      if (!cpf) continue;
      const regNum = row.matricula || '0';
      const regId = regMap.get(`${cpf}_${regNum}`);
      const existingReg = existingRegs.get(`${cpf}_${regNum}`);
      
      if (regId && row.matricula) {
        const sitFunc = existingReg?.situacao_funcional as string | undefined;
        const isPension = sitFunc === 'BENEFICIARIO PENSAO';
        
        // Rule: Determine instituidor name based on situacao_funcional (Non-pension = orgao)
        const instName = isPension ? normalizeText(row.instituidor || "") : normalizeText(row.orgao || "");
        
        if (!instName) continue;

        const existingInst = existingInstituidores.get(`${regId}_${instName}`);
        
        // Rule: Only create instituidor if it doesn't exist. Do NOT update if it does.
        // If it exists, we'll use its ID to link the contract, but we won't upsert it to protect margins.
        if (!existingInst && !instituidoresToUpsertMap.has(`${regId}_${instName}`)) {
          instituidoresToUpsertMap.set(`${regId}_${instName}`, {
            matricula_id: regId,
            nome: instName,
            updated_at: new Date().toISOString()
          });
        }
      }
    }

    let instData: { id: string, matricula_id: string, nome: string }[] = [];
    const instituidoresToUpsert = Array.from(instituidoresToUpsertMap.values());
    if (instituidoresToUpsert.length > 0) {
      console.log(`[CONTRATOS] Upserting ${instituidoresToUpsert.length} NEW instituidores...`);
      const { data, error: instError } = await withRetry(async () => {
        return await supabase
          .from('instituidores')
          .upsert(instituidoresToUpsert, { onConflict: 'matricula_id, nome' })
          .select('id, matricula_id, nome');
      });
      
      if (instError) {
        console.error("[CONTRATOS] Erro instituidores:", instError);
        throw new Error(`Erro ao salvar instituidores (Contratos): ${instError.message}`);
      }
      instData = (data as { id: string, matricula_id: string, nome: string }[]) || [];
      console.log(`[CONTRATOS] ${instData.length} novos instituidores criados.`);
    }

    // Create a map for instituidores to link them to contracts
    const instMap = new Map<string, string>();
    // First, populate with ALL existing ones
    existingInstituidores.forEach(i => {
      instMap.set(`${i.matricula_id}_${normalizeText(i.nome as string)}`, i.id as string);
    });
    // Then, add newly created ones
    instData.forEach(i => {
      instMap.set(`${i.matricula_id}_${normalizeText(i.nome)}`, i.id);
    });

    const contractsToUpsertMap = new Map<string, Record<string, unknown>>();
    for (const row of results) {
      const cpf = normalizeCPF(row.cpf || "");
      if (!cpf) continue;
      const regNum = row.matricula || '0';
      const regId = regMap.get(`${cpf}_${regNum}`);
      const existingReg = existingRegs.get(`${cpf}_${regNum}`);
      
      if (regId && row.matricula) {
        const sitFunc = existingReg?.situacao_funcional as string | undefined;
        const isPension = sitFunc === 'BENEFICIARIO PENSAO';
        
        const instName = isPension ? normalizeText(row.instituidor || "") : normalizeText(row.orgao || "");
        
        if (!instName) continue;

        const instId = instMap.get(`${regId}_${instName}`) || null;
        const contractNum = row.numero_do_contrato || '0';
        
        if (instId) {
          contractsToUpsertMap.set(`${instId}_${contractNum}`, {
            instituidor_id: instId,
            numero_contrato: contractNum,
            banco: normalizeText(row.banco || "") || null,
            orgao: normalizeText(row.orgao || "") || null,
            tipo: normalizeText(row.tipo || "") || 'EMPRESTIMO',
            uf: normalizeText(row.uf || "") || null,
            parcela: normalizeMoney(row.parcela),
            prazo: row.prazo ? parseInt(row.prazo) : null,
            updated_at: new Date().toISOString()
          });
        } else {
          console.warn(`[CONTRATOS] Instituidor não encontrado para regId: ${regId}, instName: "${instName}"`);
        }
      }
    }

    const contractsToUpsert = Array.from(contractsToUpsertMap.values());
    if (contractsToUpsert.length > 0) {
      console.log(`[CONTRATOS] Salvando ${contractsToUpsert.length} contratos em 'itens_credito'...`);
      const { error: contractError } = await withRetry(async () => {
        return await supabase
          .from('itens_credito')
          .upsert(contractsToUpsert, { onConflict: 'instituidor_id, numero_contrato' });
      });
      
      if (contractError) {
        console.error("[CONTRATOS] Erro ao salvar itens_credito:", contractError);
        throw new Error(`Erro ao salvar contratos (itens_credito): ${contractError.message}`);
      }
      console.log("[CONTRATOS] Sucesso ao salvar itens_credito!");
    } else {
      console.warn("[CONTRATOS] Nenhum contrato preparado para salvar. Verifique se os instituidores foram criados corretamente.");
    }
  };

  const processGovernoSpChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // 1. Normalização e Agrupamento inicial
    const normalizedRows = results.map(row => ({
      cpf: normalizeCPF(row.cpf || ""),
      nome: normalizeText(row.nome || ""),
      data_nascimento: normalizeDate(row.data_nascimento || ""),
      identificacao_val: normalizeText(row.identificação || row.identificacao || ""),
      data_nomeacao: normalizeDate(row.data_nomeacao || ""),
      lotacao: normalizeText(row.lotacao || ""),
      orgao: normalizeText(row.orgao || ""),
      tipo_vinculo: normalizeText(row.tipo_vinculo || ""),
      mb_consignacoes: normalizeMoney(row.mb_consignacoes),
      md_consignacoes: normalizeMoney(row.md_consignacoes),
      mb_cartao_credito: normalizeMoney(row.mb_cartao_credito),
      md_cartao_credito: normalizeMoney(row.md_cartao_credito),
      mb_cartao_beneficio: normalizeMoney(row.mb_cartao_beneficio),
      md_cartao_beneficio: normalizeMoney(row.md_cartao_beneficio),
      telefone_1: normalizePhone(row.telefone_1 || ""),
      telefone_2: normalizePhone(row.telefone_2 || ""),
      telefone_3: normalizePhone(row.telefone_3 || "")
    })).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    // --- PASSO 1: Garantir Entidade Cliente (CPF Único) com Regra de Preservação ---
    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_sp_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    // Helper para verificar se devemos preservar o valor do banco (Anti-Null e Anti-Zero)
    // Retorna true se o valor da planilha for vazio (""), nulo ou '0'
    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    // Usamos um Map para evitar CPFs duplicados no próprio lote
    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf, 
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_sp_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_sp_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Governo SP: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    // --- PASSO 2: Processar Identificações (N:1 com Cliente) com Regra de Preservação ---
    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_sp_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.identificacao}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.identificacao_val) return;

      const key = `${clientId}_${row.identificacao_val}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      // Regra Anti-Null/Zero para Identificação e Vínculos
      const data_nomeacao = !shouldPreserve(row.data_nomeacao) ? row.data_nomeacao : (currentInMap?.data_nomeacao || dbIdent?.data_nomeacao || null);
      const tipo_vinculo = !shouldPreserve(row.tipo_vinculo) ? row.tipo_vinculo : (currentInMap?.tipo_vinculo || dbIdent?.tipo_vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        identificacao: row.identificacao_val,
        data_nomeacao,
        tipo_vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_sp_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, identificacao' })
        .select('id, cliente_id, identificacao');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Governo SP: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, identificacao: string}) => [`${id.cliente_id}_${id.identificacao}`, id.id]));

    // --- PASSO 3: Inserir Lotações (N:1 com Identificação) com UPSERT (Mesclagem Inteligente de Dados como SIAPE) ---
    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('governo_sp_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.identificacao_val}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      // Regra: Para campos não margens, use a preservação do banco/mapa
      const lotacao = !shouldPreserve(row.lotacao) ? row.lotacao : (currentInMap?.lotacao || existingLot?.lotacao || null);
      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);

      // Margens devem ser atualizadas mesmo se vierem vazias (ou zeros) para refletir o estado real
      const mb_consignacoes = row.mb_consignacoes !== undefined ? row.mb_consignacoes : (currentInMap?.mb_consignacoes ?? existingLot?.mb_consignacoes ?? null);
      const md_consignacoes = row.md_consignacoes !== undefined ? row.md_consignacoes : (currentInMap?.md_consignacoes ?? existingLot?.md_consignacoes ?? null);
      const mb_cartao_credito = row.mb_cartao_credito !== undefined ? row.mb_cartao_credito : (currentInMap?.mb_cartao_credito ?? existingLot?.mb_cartao_credito ?? null);
      const md_cartao_credito = row.md_cartao_credito !== undefined ? row.md_cartao_credito : (currentInMap?.md_cartao_credito ?? existingLot?.md_cartao_credito ?? null);
      const mb_cartao_beneficio = row.mb_cartao_beneficio !== undefined ? row.mb_cartao_beneficio : (currentInMap?.mb_cartao_beneficio ?? existingLot?.mb_cartao_beneficio ?? null);
      const md_cartao_beneficio = row.md_cartao_beneficio !== undefined ? row.md_cartao_beneficio : (currentInMap?.md_cartao_beneficio ?? existingLot?.md_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        lotacao,
        orgao,
        mb_consignacoes,
        md_consignacoes,
        mb_cartao_credito,
        md_cartao_credito,
        mb_cartao_beneficio,
        md_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      // 1. Limpamos quaisquer registros antigos para evitar duplicações históricas acumuladas em lotes (anti-timeout/anti-URL-limit)
      try {
        await deleteInBatches('governo_sp_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        const msg = delErr instanceof Error ? delErr.message : String(delErr);
        throw new Error(`Erro ao limpar lotações Governo SP antigas: ${msg}`);
      }

      // 2. Inserimos as novas lotações mescladas (agora sem perigo de colisão ou duplicação)
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('governo_sp_lotacoes').insert(lotacaoRows);
      });
      if (lotErr) throw new Error(`Erro ao salvar lotações Governo SP: ${lotErr.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const govSpMarginKeys = ['mb_consignacoes', 'md_consignacoes', 'mb_cartao_credito', 'md_cartao_credito', 'mb_cartao_beneficio', 'md_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, govSpMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('governo_sp_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processPrefeituraSpChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // 1. Normalização e Agrupamento inicial
    const normalizedRows = results.map(row => ({
      cpf: normalizeCPF(row.cpf || ""),
      nome: normalizeText(row.nome || ""),
      data_nascimento: normalizeDate(row.data_nascimento || ""),
      identificacao_val: normalizeText(row.identificação || row.identificacao || ""),
      data_nomeacao: normalizeDate(row.data_nomeacao || ""),
      lotacao: normalizeText(row.lotacao || ""),
      orgao: normalizeText(row.orgao || ""),
      tipo_vinculo: normalizeText(row.tipo_vinculo || ""),
      mb_consignacoes: normalizeMoney(row.mb_consignacoes),
      md_consignacoes: normalizeMoney(row.md_consignacoes),
      mb_cartao_beneficio: normalizeMoney(row.mb_cartao_beneficio),
      md_cartao_beneficio: normalizeMoney(row.md_cartao_beneficio),
      telefone_1: normalizePhone(row.telefone_1 || ""),
      telefone_2: normalizePhone(row.telefone_2 || ""),
      telefone_3: normalizePhone(row.telefone_3 || "")
    })).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    // --- PASSO 1: Garantir Entidade Cliente (CPF Único) com Regra de Preservação ---
    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_sp_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_sp_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_sp_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Prefeitura SP: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    // --- PASSO 2: Processar Identificações (N:1 com Cliente) com Regra de Preservação ---
    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_sp_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.identificacao}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.identificacao_val) return;

      const key = `${clientId}_${row.identificacao_val}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      // Regra Anti-Null/Zero para Identificação
      const data_nomeacao = !shouldPreserve(row.data_nomeacao) ? row.data_nomeacao : (currentInMap?.data_nomeacao || dbIdent?.data_nomeacao || null);
      const tipo_vinculo = !shouldPreserve(row.tipo_vinculo) ? row.tipo_vinculo : (currentInMap?.tipo_vinculo || dbIdent?.tipo_vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        identificacao: row.identificacao_val,
        data_nomeacao,
        tipo_vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_sp_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, identificacao' })
        .select('id, cliente_id, identificacao');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Prefeitura SP: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, identificacao: string}) => [`${id.cliente_id}_${id.identificacao}`, id.id]));

    // --- PASSO 3: Inserir Lotações (N:1 com Identificação) com UPSERT (Mesclagem Inteligente de Dados como SIAPE) ---
    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_sp_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.identificacao_val}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      // Regra: Para campos não margens, use a preservação do banco/mapa
      const lotacao = !shouldPreserve(row.lotacao) ? row.lotacao : (currentInMap?.lotacao || existingLot?.lotacao || null);
      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);

      // Margens devem ser atualizadas mesmo se vierem vazias (ou zeros) para refletir o estado real
      const mb_consignacoes = row.mb_consignacoes !== undefined ? row.mb_consignacoes : (currentInMap?.mb_consignacoes ?? existingLot?.mb_consignacoes ?? null);
      const md_consignacoes = row.md_consignacoes !== undefined ? row.md_consignacoes : (currentInMap?.md_consignacoes ?? existingLot?.md_consignacoes ?? null);
      const mb_cartao_beneficio = row.mb_cartao_beneficio !== undefined ? row.mb_cartao_beneficio : (currentInMap?.mb_cartao_beneficio ?? existingLot?.mb_cartao_beneficio ?? null);
      const md_cartao_beneficio = row.md_cartao_beneficio !== undefined ? row.md_cartao_beneficio : (currentInMap?.md_cartao_beneficio ?? existingLot?.md_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        lotacao,
        orgao,
        mb_consignacoes,
        md_consignacoes,
        mb_cartao_beneficio,
        md_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      // 1. Limpamos quaisquer registros antigos para evitar duplicações históricas acumuladas em lotes (anti-timeout/anti-URL-limit)
      try {
        await deleteInBatches('prefeitura_sp_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        const msg = delErr instanceof Error ? delErr.message : String(delErr);
        throw new Error(`Erro ao limpar lotações Prefeitura SP antigas: ${msg}`);
      }

      // 2. Inserimos as novas lotações mescladas (agora sem perigo de colisão ou duplicação)
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('prefeitura_sp_lotacoes').insert(lotacaoRows);
      });
      if (lotErr) throw new Error(`Erro ao salvar lotações Prefeitura SP: ${lotErr.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const pmspMarginKeys = ['mb_consignacoes', 'md_consignacoes', 'mb_cartao_beneficio', 'md_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, pmspMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('prefeitura_sp_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processGovernoPiChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // 1. Normalização das Chaves e Valores do CSV com suporte flexível
    const normalizedRows = results.map(rawRow => {
      const row: Record<string, string | undefined> = {};
      Object.keys(rawRow).forEach(key => {
        const normKey = normalizeHeaderKey(key);
        row[normKey] = rawRow[key];
      });

      return {
        cpf: normalizeCPF(row["cpf"] || ""),
        nome: normalizeText(row["nome"] || ""),
        data_nascimento: normalizeDate(row["datanascimento"] || row["datadenascimento"] || ""),
        matricula: normalizeText(row["matricula"] || ""),
        vinculo: normalizeText(row["vinculo"] || row["tipovinculo"] || row["situacaofuncional"] || ""),
        telefone_1: normalizePhone(row["telefone1"] || row["telefone"] || ""),
        telefone_2: normalizePhone(row["telefone2"] || ""),
        telefone_3: normalizePhone(row["telefone3"] || ""),
        orgao: normalizeText(row["orgao"] || ""),
        margem_disponivel_emprestimo: normalizeMoney(row["margemdisponivelemprestimo"] || row["margemdisponivel"] || row["margememprestimo"] || row["margememprestimoconsignado"]),
        margem_cartao_consignado: normalizeMoney(row["margemcartaoconsignado"] || row["margemcartao"] || row["margemcartaoconsignavel5"] || row["margemrcc"] || row["rcc"]),
        margem_cartao_beneficio: normalizeMoney(row["margemcartaobeneficio"] || row["margembeneficio"] || row["margemcartaobeneficio5"] || row["margem5"])
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    // --- PASSO 1: Garantir Entidade Cliente (CPF Único) ---
    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_pi_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_pi_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_pi_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Governo Piauí: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    // --- PASSO 2: Processar Identificações (Matriculas) ---
    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_pi_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_pi_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' })
        .select('id, cliente_id, matricula');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Governo Piauí: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, matricula: string}) => [`${id.cliente_id}_${id.matricula}`, id.id]));

    // --- PASSO 3: Inserir Lotações (Margins) com UPSERT (Mesclagem Inteligente de Dados como SIAPE) ---
    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('governo_pi_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.matricula}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      // Órgão é preservado se vier vazio no CSV
      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);

      // Margens devem ser atualizadas mesmo se vierem vazias (ou zeros) para refletir o estado real
      const margem_disponivel_emprestimo = row.margem_disponivel_emprestimo !== undefined ? row.margem_disponivel_emprestimo : (currentInMap?.margem_disponivel_emprestimo ?? existingLot?.margem_disponivel_emprestimo ?? null);
      const margem_cartao_consignado = row.margem_cartao_consignado !== undefined ? row.margem_cartao_consignado : (currentInMap?.margem_cartao_consignado ?? existingLot?.margem_cartao_consignado ?? null);
      const margem_cartao_beneficio = row.margem_cartao_beneficio !== undefined ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? existingLot?.margem_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        orgao,
        margem_disponivel_emprestimo,
        margem_cartao_consignado,
        margem_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      // 1. Limpamos quaisquer registros antigos para evitar duplicações históricas acumuladas em lotes (anti-timeout/anti-URL-limit)
      try {
        await deleteInBatches('governo_pi_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        const msg = delErr instanceof Error ? delErr.message : String(delErr);
        throw new Error(`Erro ao limpar lotações Governo Piauí antigas: ${msg}`);
      }

      // 2. Inserimos as novas lotações mescladas (agora sem perigo de colisão ou duplicação)
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('governo_pi_lotacoes').insert(lotacaoRows);
      });
      if (lotErr) throw new Error(`Erro ao salvar lotações Governo Piauí: ${lotErr.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const govPiMarginKeys = ['margem_disponivel_emprestimo', 'margem_cartao_consignado', 'margem_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, govPiMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('governo_pi_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processGovernoMaChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // 1. Normalização
    const normalizedRows = results.map(row => ({
      cpf: normalizeCPF(row.cpf || ""),
      nome: normalizeText(row.nome || ""),
      data_nascimento: normalizeDate(row.data_nascimento || ""),
      matricula: normalizeText(row.matricula || ""),
      vinculo: normalizeText(row.vinculo || ""),
      telefone_1: normalizePhone(row.telefone_1 || ""),
      telefone_2: normalizePhone(row.telefone_2 || ""),
      telefone_3: normalizePhone(row.telefone_3 || ""),
      orgao: normalizeText(row.orgao || ""),
      margem_emprestimo_consignado: normalizeMoney(row.margem_emprestimo_consignado),
      margem_cartao_consignado: normalizeMoney(row.margem_cartao_consignado),
      margem_cartao_beneficio: normalizeMoney(row.margem_cartao_beneficio)
    })).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    // --- PASSO 1: Garantir Entidade Cliente (CPF Único) ---
    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_ma_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_ma_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_ma_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Governo Maranhão: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    // --- PASSO 2: Processar Identificações (Matriculas) ---
    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_ma_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_ma_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' })
        .select('id, cliente_id, matricula');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Governo Maranhão: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, matricula: string}) => [`${id.cliente_id}_${id.matricula}`, id.id]));

    // --- PASSO 3: Inserir Lotações (Margins) com UPSERT (Mesclagem Inteligente de Dados como SIAPE) ---
    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('governo_ma_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.matricula}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      // Órgão é preservado se vier vazio no CSV
      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);

      // Margens devem ser atualizadas mesmo se vierem vazias (ou zeros) para refletir o estado real
      const margem_emprestimo_consignado = row.margem_emprestimo_consignado !== undefined ? row.margem_emprestimo_consignado : (currentInMap?.margem_emprestimo_consignado ?? existingLot?.margem_emprestimo_consignado ?? null);
      const margem_cartao_consignado = row.margem_cartao_consignado !== undefined ? row.margem_cartao_consignado : (currentInMap?.margem_cartao_consignado ?? existingLot?.margem_cartao_consignado ?? null);
      const margem_cartao_beneficio = row.margem_cartao_beneficio !== undefined ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? existingLot?.margem_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        orgao,
        margem_emprestimo_consignado,
        margem_cartao_consignado,
        margem_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      // 1. Limpamos quaisquer registros antigos para evitar duplicações históricas acumuladas em lotes (anti-timeout/anti-URL-limit)
      try {
        await deleteInBatches('governo_ma_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        const msg = delErr instanceof Error ? delErr.message : String(delErr);
        throw new Error(`Erro ao limpar lotações Governo Maranhão antigas: ${msg}`);
      }

      // 2. Inserimos as novas lotações mescladas (agora sem perigo de colisão ou duplicação)
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('governo_ma_lotacoes').insert(lotacaoRows);
      });
      if (lotErr) throw new Error(`Erro ao salvar lotações Governo Maranhão: ${lotErr.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const govMaMarginKeys = ['margem_emprestimo_consignado', 'margem_cartao_consignado', 'margem_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, govMaMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('governo_ma_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processGovernoRrChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpfs, nome, data_de_nascimento, matricula, origem, regime_contratacao, margem_emprestimo, margem_cartao, margem_cartao_beneficio, telefone_1, telefone_2, telefone_3
    const normalizedRows = results.map(row => ({
      cpf: normalizeCPF(row.cpf || ""),
      nome: normalizeText(row.nome || ""),
      data_nascimento: normalizeDate(row.data_de_nascimento || row.data_nascimento || ""),
      matricula: normalizeText(row.matricula || ""),
      origem: normalizeText(row.origem || ""),
      regime_contratacao: normalizeText(row.regime_contratacao || ""),
      margem_emprestimo: normalizeMoney(row.margem_emprestimo),
      margem_cartao: normalizeMoney(row.margem_cartao),
      margem_cartao_beneficio: normalizeMoney(row.margem_cartao_beneficio),
      telefone_1: normalizePhone(row.telefone_1 || row.tefefone_1 || ""),
      telefone_2: normalizePhone(row.telefone_2 || ""),
      telefone_3: normalizePhone(row.telefone_3 || "")
    })).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_rr_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_rr_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_rr_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes GOV RR: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_rr_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const regime_contratacao = !shouldPreserve(row.regime_contratacao) ? row.regime_contratacao : (currentInMap?.regime_contratacao || dbIdent?.regime_contratacao || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        regime_contratacao,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_rr_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' })
        .select('id, cliente_id, matricula');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar matrículas GOV RR: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, matricula: string}) => [`${id.cliente_id}_${id.matricula}`, id.id]));

    // --- PASSO 3: Inserir Lotações (Instituidores) com UPSERT (Mesclagem Inteligente de Dados como SIAPE) ---
    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('governo_rr_instituidores', 'matricula_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.matricula_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.matricula}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      // Origem é preservado se vier vazio no CSV
      const origem = !shouldPreserve(row.origem) ? row.origem : (currentInMap?.origem || existingLot?.origem || null);

      // Margens devem ser atualizadas mesmo se vierem vazias (ou zeros) para refletir o estado real
      const margem_emprestimo = row.margem_emprestimo !== undefined ? row.margem_emprestimo : (currentInMap?.margem_emprestimo ?? existingLot?.margem_emprestimo ?? null);
      const margem_cartao = row.margem_cartao !== undefined ? row.margem_cartao : (currentInMap?.margem_cartao ?? existingLot?.margem_cartao ?? null);
      const margem_cartao_beneficio = row.margem_cartao_beneficio !== undefined ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? existingLot?.margem_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        matricula_id: identId,
        origem,
        margem_emprestimo,
        margem_cartao,
        margem_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      // 1. Limpamos quaisquer registros antigos para evitar duplicações históricas acumuladas em lotes (anti-timeout/anti-URL-limit)
      try {
        await deleteInBatches('governo_rr_instituidores', 'matricula_id', identIds);
      } catch (delErr) {
        const msg = delErr instanceof Error ? delErr.message : String(delErr);
        throw new Error(`Erro ao limpar instituidores GOV RR antigos: ${msg}`);
      }

      // 2. Inserimos as novas lotações mescladas (agora sem perigo de colisão ou duplicação)
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('governo_rr_instituidores').insert(lotacaoRows);
      });
      if (lotErr) throw new Error(`Erro ao salvar instituidores GOV RR: ${lotErr.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const govRrMarginKeys = ['margem_emprestimo', 'margem_cartao', 'margem_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.matricula_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.matricula_id as string), lot, govRrMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('governo_rr_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processGovernoRjChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf, nome, data_de_nascimento, telefone, orgao, matricula
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        data_nascimento: normalizeDate(normRow.datadenascimento || normRow.data_de_nascimento || normRow.datanascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_rj_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      applyClientLoteTracking('governo_rj_clientes', row, existingClientsMap.get(row.cpf as string), loteNowIso);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_rj_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes GOV RJ: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_rj_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_rj_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas GOV RJ: ${identErr?.message}`);
  };

  const processPrefeituraSantoAndreChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,data_de_nascimento,telefone_1,telefone_2,telefone_3,orgao,matricula,vinculo,margem_bruta_cartao,margem_liquida_cartao
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        data_nascimento: normalizeDate(normRow.datadenascimento || normRow.data_de_nascimento || normRow.datanascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        vinculo: normalizeText(normRow.vinculo || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || ""),
        margem_bruta_cartao: normalizeMoney(normRow.margem_bruta_cartao || normRow.margembrutacartao || "0"),
        margem_liquida_cartao: normalizeMoney(normRow.margem_liquida_cartao || normRow.margemliquidacartao || "0")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_santo_andre_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_santo_andre_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_santo_andre_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes PSA: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_santo_andre_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);
      const margem_bruta_cartao = !shouldPreserve(row.margem_bruta_cartao) ? row.margem_bruta_cartao : (currentInMap?.margem_bruta_cartao || dbIdent?.margem_bruta_cartao || 0.00);
      const margem_liquida_cartao = !shouldPreserve(row.margem_liquida_cartao) ? row.margem_liquida_cartao : (currentInMap?.margem_liquida_cartao || dbIdent?.margem_liquida_cartao || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        vinculo,
        margem_bruta_cartao,
        margem_liquida_cartao,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_santo_andre_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas PSA: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const psaMarginKeys = ['margem_bruta_cartao', 'margem_liquida_cartao'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, psaMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('prefeitura_santo_andre_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processPrefeituraPontaGrossaChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      const parsedAge = parseInt(normRow.idade || "");
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        idade: !isNaN(parsedAge) && parsedAge > 0 ? parsedAge : null,
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        origem: normalizeText(normRow.origem || normRow.orgao || ""),
        situacao: normalizeText(normRow.situacao || normRow.situacao_funcional || ""),
        vinculo: normalizeText(normRow.vinculo || ""),
        margem_total: normalizeMoney(normRow.margem_total || normRow.margemtotal || ""),
        margem_disponivel: normalizeMoney(normRow.margem_disponivel || normRow.margemdisponivel || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_ponta_grossa_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const idade = row.idade !== null ? row.idade : ((existingInMap?.idade || dbClient?.idade || null) as number | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        idade,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_ponta_grossa_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_ponta_grossa_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Ponta Grossa: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_ponta_grossa_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const origem = !shouldPreserve(row.origem) ? row.origem : (currentInMap?.origem || dbIdent?.origem || null);
      const situacao = !shouldPreserve(row.situacao) ? row.situacao : (currentInMap?.situacao || dbIdent?.situacao || null);
      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);
      const margem_total = !shouldPreserve(row.margem_total) ? row.margem_total : (currentInMap?.margem_total || dbIdent?.margem_total || 0.00);
      const margem_disponivel = !shouldPreserve(row.margem_disponivel) ? row.margem_disponivel : (currentInMap?.margem_disponivel || dbIdent?.margem_disponivel || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        origem,
        situacao,
        vinculo,
        margem_total,
        margem_disponivel,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_ponta_grossa_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas Ponta Grossa: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const pgMarginKeys = ['margem_total', 'margem_disponivel'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, pgMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('prefeitura_ponta_grossa_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processPrefeituraFozDoIguacuChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,matricula,margem_total,margem_disponivel,margem_total_cartao,margem_disponivel_cartao,origem,vinculo,telefone_1,telefone_2,telefone_3
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        origem: normalizeText(normRow.origem || normRow.orgao || ""),
        vinculo: normalizeText(normRow.vinculo || ""),
        margem_total: normalizeMoney(normRow.margem_total || normRow.margemtotal || ""),
        margem_disponivel: normalizeMoney(normRow.margem_disponivel || normRow.margemdisponivel || ""),
        margem_total_cartao: normalizeMoney(normRow.margem_total_cartao || normRow.margemtotalcartao || ""),
        margem_disponivel_cartao: normalizeMoney(normRow.margem_disponivel_cartao || normRow.margemdisponivelcartao || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_foz_do_iguacu_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName ||
                             dbNameUpper === "" ||
                             dbNameUpper === "MOCK" ||
                             dbNameUpper.includes("MOCK") ||
                             dbNameUpper.includes("NAO INFORMADO") ||
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_foz_do_iguacu_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_foz_do_iguacu_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Foz do Iguaçu: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_foz_do_iguacu_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const origem = !shouldPreserve(row.origem) ? row.origem : (currentInMap?.origem || dbIdent?.origem || null);
      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);
      const margem_total = !shouldPreserve(row.margem_total) ? row.margem_total : (currentInMap?.margem_total || dbIdent?.margem_total || 0.00);
      const margem_disponivel = !shouldPreserve(row.margem_disponivel) ? row.margem_disponivel : (currentInMap?.margem_disponivel || dbIdent?.margem_disponivel || 0.00);
      const margem_total_cartao = !shouldPreserve(row.margem_total_cartao) ? row.margem_total_cartao : (currentInMap?.margem_total_cartao || dbIdent?.margem_total_cartao || 0.00);
      const margem_disponivel_cartao = !shouldPreserve(row.margem_disponivel_cartao) ? row.margem_disponivel_cartao : (currentInMap?.margem_disponivel_cartao || dbIdent?.margem_disponivel_cartao || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        origem,
        vinculo,
        margem_total,
        margem_disponivel,
        margem_total_cartao,
        margem_disponivel_cartao,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_foz_do_iguacu_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas Foz do Iguaçu: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const fozMarginKeys = ['margem_total', 'margem_disponivel', 'margem_total_cartao', 'margem_disponivel_cartao'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, fozMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('prefeitura_foz_do_iguacu_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processAmazonPrevChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,data_nascimento,matricula,orgao,lotacao,situacao_funcional,salario,margem,telefone_1,telefone_2
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || normRow.nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_origem || normRow.empresa || "AMAZON PREV"),
        lotacao: normalizeText(normRow.lotacao || normRow.secretaria || normRow.departamento || ""),
        situacao_funcional: normalizeText(normRow.situacao_funcional || normRow.situacao || normRow.vinculo || ""),
        salario: normalizeMoney(normRow.salario || normRow.renda || normRow.remuneracao || ""),
        margem: normalizeMoney(normRow.margem || normRow.margem_consignavel || normRow.margem_disponivel || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('amazon_prev_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = row.data_nascimento || ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('amazon_prev_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('amazon_prev_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Amazon Prev: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));
    const clientIds = Array.from(cpfToClientId.values());

    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('amazon_prev_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || "AMAZON PREV");
      const lotacao = !shouldPreserve(row.lotacao) ? row.lotacao : (currentInMap?.lotacao || dbIdent?.lotacao || null);
      const situacao_funcional = !shouldPreserve(row.situacao_funcional) ? row.situacao_funcional : (currentInMap?.situacao_funcional || dbIdent?.situacao_funcional || null);
      const salario = !shouldPreserve(row.salario) ? row.salario : (currentInMap?.salario || dbIdent?.salario || 0.00);
      const margem = !shouldPreserve(row.margem) ? row.margem : (currentInMap?.margem || dbIdent?.margem || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        lotacao,
        situacao_funcional,
        salario,
        margem,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('amazon_prev_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas Amazon Prev: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const amazonMarginKeys = ['margem'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, amazonMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('amazon_prev_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processPrefeituraContagemChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,data_de_nascimento,telefone_1,telefone_2,telefone_3,orgao,matricula,data_de_admissao,situacao_do_funcionario,margem_emprestimo_bruta,margem_emprestimo_liquida,margem_cartao_bruta,margem_cartao_liquida
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        data_nascimento: normalizeDate(normRow.datadenascimento || normRow.data_de_nascimento || normRow.datanascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        data_admissao: normalizeDate(normRow.datadeadmissao || normRow.data_de_admissao || normRow.dataadmissao || ""),
        situacao_funcionario: normalizeText(normRow.situacaodofuncionario || normRow.situacao_do_funcionario || normRow.situacaofuncionario || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || ""),
        margem_emprestimo_bruta: normalizeMoney(normRow.margem_emprestimo_bruta || normRow.margememprestimobruta || "0"),
        margem_emprestimo_liquida: normalizeMoney(normRow.margem_emprestimo_liquida || normRow.margememprestimoliquida || "0"),
        margem_cartao_bruta: normalizeMoney(normRow.margem_cartao_bruta || normRow.margemcartaobruta || "0"),
        margem_cartao_liquida: normalizeMoney(normRow.margem_cartao_liquida || normRow.margemcartaoliquida || "0")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_contagem_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_contagem_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_contagem_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes PC: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_contagem_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const data_admissao = !shouldPreserve(row.data_admissao) ? row.data_admissao : (currentInMap?.data_admissao || dbIdent?.data_admissao || null);
      const situacao_funcionario = !shouldPreserve(row.situacao_funcionario) ? row.situacao_funcionario : (currentInMap?.situacao_funcionario || dbIdent?.situacao_funcionario || null);
      const margem_emprestimo_bruta = !shouldPreserve(row.margem_emprestimo_bruta) ? row.margem_emprestimo_bruta : (currentInMap?.margem_emprestimo_bruta || dbIdent?.margem_emprestimo_bruta || 0.00);
      const margem_emprestimo_liquida = !shouldPreserve(row.margem_emprestimo_liquida) ? row.margem_emprestimo_liquida : (currentInMap?.margem_emprestimo_liquida || dbIdent?.margem_emprestimo_liquida || 0.00);
      const margem_cartao_bruta = !shouldPreserve(row.margem_cartao_bruta) ? row.margem_cartao_bruta : (currentInMap?.margem_cartao_bruta || dbIdent?.margem_cartao_bruta || 0.00);
      const margem_cartao_liquida = !shouldPreserve(row.margem_cartao_liquida) ? row.margem_cartao_liquida : (currentInMap?.margem_cartao_liquida || dbIdent?.margem_cartao_liquida || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        data_admissao,
        situacao_funcionario,
        margem_emprestimo_bruta,
        margem_emprestimo_liquida,
        margem_cartao_bruta,
        margem_cartao_liquida,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_contagem_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas PC: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const pcMarginKeys = ['margem_emprestimo_bruta', 'margem_emprestimo_liquida', 'margem_cartao_bruta', 'margem_cartao_liquida'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, pcMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('prefeitura_contagem_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processGovernoMgChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,data_nascimento,telefone_1,telefone_2,orgao,matricula,margem_70,margem_emprestimo,cartao_credito,cartao_beneficio
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || normRow.nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || normRow.telefone2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || normRow.telefone3 || ""),
        margem_70: normalizeMoney(normRow.margem_70 || normRow.margem70 || normRow.saldo_70 || "0"),
        margem_emprestimo: normalizeMoney(normRow.margem_emprestimo || normRow.margememprestimo || "0"),
        cartao_credito: normalizeMoney(normRow.cartao_credito || normRow.cartaocredito || normRow.margem_cartao || "0"),
        cartao_beneficio: normalizeMoney(normRow.cartao_beneficio || normRow.cartaobeneficio || normRow.margem_beneficio || "0")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_mg_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_mg_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_mg_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes MG: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_mg_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const margem_70 = !shouldPreserve(row.margem_70) ? row.margem_70 : (currentInMap?.margem_70 || dbIdent?.margem_70 || 0.00);
      const margem_emprestimo = !shouldPreserve(row.margem_emprestimo) ? row.margem_emprestimo : (currentInMap?.margem_emprestimo || dbIdent?.margem_emprestimo || 0.00);
      const cartao_credito = !shouldPreserve(row.cartao_credito) ? row.cartao_credito : (currentInMap?.cartao_credito || dbIdent?.cartao_credito || 0.00);
      const cartao_beneficio = !shouldPreserve(row.cartao_beneficio) ? row.cartao_beneficio : (currentInMap?.cartao_beneficio || dbIdent?.cartao_beneficio || dbIdent?.margem_beneficio || 0.00);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        margem_70,
        margem_emprestimo,
        cartao_credito,
        cartao_beneficio,
        margem_beneficio: cartao_beneficio,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      const res = await supabase.from('governo_mg_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });

      if (res.error && res.error.message && res.error.message.includes("in the schema cache")) {
        const fallbackRows = identRows.map((r: Record<string, unknown>) => {
          const rowCopy: Record<string, unknown> = {
            cliente_id: r.cliente_id,
            matricula: r.matricula,
            orgao: r.orgao,
            margem_emprestimo: r.margem_emprestimo,
            margem_beneficio: r.cartao_beneficio ?? r.margem_beneficio ?? 0.00,
            updated_at: r.updated_at
          };
          if (!res.error.message.includes("'margem_70'")) rowCopy.margem_70 = r.margem_70;
          if (!res.error.message.includes("'cartao_credito'")) rowCopy.cartao_credito = r.cartao_credito;
          return rowCopy;
        });

        const retryRes = await supabase.from('governo_mg_matriculas')
          .upsert(fallbackRows, { onConflict: 'cliente_id,matricula' });

        if (retryRes.error && retryRes.error.message && retryRes.error.message.includes("in the schema cache")) {
          const minimalRows = identRows.map((r: Record<string, unknown>) => ({
            cliente_id: r.cliente_id,
            matricula: r.matricula,
            orgao: r.orgao,
            margem_emprestimo: r.margem_emprestimo,
            margem_beneficio: r.cartao_beneficio ?? r.margem_beneficio ?? 0.00,
            updated_at: r.updated_at
          }));
          return await supabase.from('governo_mg_matriculas')
            .upsert(minimalRows, { onConflict: 'cliente_id,matricula' });
        }
        return retryRes;
      }
      return res;
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas MG: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const mgMarginKeys = ['margem_70', 'margem_emprestimo', 'cartao_credito', 'cartao_beneficio'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, mgMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('governo_mg_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processGovernoMsChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,telefone,orgao,matricula
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_ms_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      // Regra do Nome: O nome do cliente só é sobrescrito se o valor no banco estiver como null ou "MOCK/NÃO INFORMADO"
      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      // Anti-Null/Zero para os demais campos de clientes (se vier nulo/vazio, não sobrescreve dado do banco)
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      applyClientLoteTracking('governo_ms_clientes', row, existingClientsMap.get(row.cpf as string), loteNowIso);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_ms_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes MS: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_ms_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_ms_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas MS: ${identErr?.message}`);
  };

  const processPrefeituraNatalChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || ""),
        nome: normalizeText(normRow.nome || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        vinculo: normalizeText(normRow.vinculo || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        margem_emprestimo_consignado: normalizeMoney(normRow.margem_emprestimo_consignado || normRow.margem_emprestimo || ""),
        margem_cartao_consignado: normalizeMoney(normRow.margem_cartao_consignado || normRow.margem_cartao || ""),
        margem_cartao_beneficio: normalizeMoney(normRow.margem_cartao_beneficio || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_natal_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_natal_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_natal_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Prefeitura de Natal: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_natal_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_natal_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' })
        .select('id, cliente_id, matricula');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Prefeitura de Natal: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, matricula: string}) => [`${id.cliente_id}_${id.matricula}`, id.id]));

    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_natal_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.matricula}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);
      const margem_emprestimo_consignado = row.margem_emprestimo_consignado !== undefined ? row.margem_emprestimo_consignado : (currentInMap?.margem_emprestimo_consignado ?? existingLot?.margem_emprestimo_consignado ?? null);
      const margem_cartao_consignado = row.margem_cartao_consignado !== undefined ? row.margem_cartao_consignado : (currentInMap?.margem_cartao_consignado ?? existingLot?.margem_cartao_consignado ?? null);
      const margem_cartao_beneficio = row.margem_cartao_beneficio !== undefined ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? existingLot?.margem_cartao_beneficio ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        orgao,
        margem_emprestimo_consignado,
        margem_cartao_consignado,
        margem_cartao_beneficio,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      try {
        await deleteInBatches('prefeitura_natal_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        console.warn("Erro ao limpar lotações antigas Prefeitura de Natal:", delErr);
      }
      
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('prefeitura_natal_lotacoes')
          .insert(lotacaoRows);
      });

      if (lotErr) throw new Error(`Erro ao salvar lotações Prefeitura de Natal: ${lotErr?.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const natalMarginKeys = ['margem_emprestimo_consignado', 'margem_cartao_consignado', 'margem_cartao_beneficio'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, natalMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('prefeitura_natal_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processPrefeituraPortoVelhoChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || ""),
        nome: normalizeText(normRow.nome || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        vinculo: normalizeText(normRow.vinculo || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || ""),
        orgao: normalizeText(normRow.convenio || normRow.orgao || ""),
        margem_emprestimo: normalizeMoney(normRow.margem_emprestimo || normRow.margem_emprestimo_consignado || ""),
        margem_cartao_consignado: normalizeMoney(normRow.margem_cartao_consignado || normRow.margem_cartao || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_porto_velho_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = !shouldPreserve(row.data_nascimento) ? row.data_nascimento : ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('prefeitura_porto_velho_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('prefeitura_porto_velho_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes Prefeitura Porto Velho: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_porto_velho_identificacoes', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { data: identsData, error: identErr } = await withRetry(async () => {
      return await supabase.from('prefeitura_porto_velho_identificacoes')
        .upsert(identRows, { onConflict: 'cliente_id, matricula' })
        .select('id, cliente_id, matricula');
    });

    if (identErr || !identsData) throw new Error(`Erro ao salvar identificações Prefeitura Porto Velho: ${identErr?.message}`);

    const keyToIdentId = new Map<string, string>(identsData.map((id: {id: string, cliente_id: string, matricula: string}) => [`${id.cliente_id}_${id.matricula}`, id.id]));

    const identIds = Array.from(keyToIdentId.values());
    const existingLotacoesRaw = await fetchInBatches<Record<string, unknown>>('prefeitura_porto_velho_lotacoes', 'identificacao_id', identIds);
    const existingLotacoesMap = new Map(existingLotacoesRaw.map(l => [l.identificacao_id as string, l]));

    const lotacoesToUpsertMap = new Map<string, Record<string, unknown>>();
    const identIdToClientId = new Map<string, string>();

    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      const identId = keyToIdentId.get(`${clientId}_${row.matricula}`);
      if (!identId || !clientId) return;
      identIdToClientId.set(identId, clientId);

      const existingLot = existingLotacoesMap.get(identId);
      const currentInMap = lotacoesToUpsertMap.get(identId);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || existingLot?.orgao || null);
      const margem_emprestimo = row.margem_emprestimo !== undefined ? row.margem_emprestimo : (currentInMap?.margem_emprestimo ?? existingLot?.margem_emprestimo ?? null);
      const margem_cartao_consignado = row.margem_cartao_consignado !== undefined ? row.margem_cartao_consignado : (currentInMap?.margem_cartao_consignado ?? existingLot?.margem_cartao_consignado ?? null);

      lotacoesToUpsertMap.set(identId, {
        identificacao_id: identId,
        orgao,
        margem_emprestimo,
        margem_cartao_consignado,
        lote_id: loteId,
        updated_at: new Date().toISOString()
      });
    });

    const lotacaoRows = Array.from(lotacoesToUpsertMap.values());

    if (lotacaoRows.length > 0) {
      try {
        await deleteInBatches('prefeitura_porto_velho_lotacoes', 'identificacao_id', identIds);
      } catch (delErr) {
        console.warn("Erro ao limpar lotações antigas Prefeitura Porto Velho:", delErr);
      }
      
      const { error: lotErr } = await withRetry(async () => {
        return await supabase.from('prefeitura_porto_velho_lotacoes')
          .insert(lotacaoRows);
      });

      if (lotErr) throw new Error(`Erro ao salvar lotações Prefeitura Porto Velho: ${lotErr?.message}`);

      const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
      const marginChangedIds = new Set<string>();
      const pvMarginKeys = ['margem_emprestimo', 'margem_cartao_consignado'];
      for (const lot of lotacaoRows) {
        const cid = identIdToClientId.get(lot.identificacao_id as string);
        if (!cid || newClientIds.has(cid)) continue;
        if (hasMarginValuesChanged(existingLotacoesMap.get(lot.identificacao_id as string), lot, pvMarginKeys)) {
          marginChangedIds.add(cid);
        }
      }
      await markMarginUpdatesBatch('prefeitura_porto_velho_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
    }
  };

  const processGovernoBaChunk = async (results: Record<string, string | undefined>[], loteId: string) => {
    // cpf,nome,matricula,margem_emprestimo_total,margem_emprestimo_disponivel,orgao,secretaria,situacao,tipo_servidor,telefone
    const normalizedRows = results.map(row => {
      const normRow = normalizeRowKeys(row);
      return {
        cpf: normalizeCPF(normRow.cpf || normRow.cpf_numero || ""),
        nome: normalizeText(normRow.nome || normRow.nome_completo || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || ""),
        orgao: normalizeText(normRow.orgao || normRow.orgao_nome || ""),
        secretaria: normalizeText(normRow.secretaria || ""),
        situacao: normalizeText(normRow.situacao || ""),
        tipo_servidor: normalizeText(normRow.tipo_servidor || normRow.tipo || ""),
        margem_emprestimo_total: normalizeMoney(normRow.margem_emprestimo_total || normRow.margem_total || ""),
        margem_emprestimo_disponivel: normalizeMoney(normRow.margem_emprestimo_disponivel || normRow.margem_disponivel || normRow.margem_emprestimo || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_ba_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_ba_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_ba_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes BA: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_ba_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const secretaria = !shouldPreserve(row.secretaria) ? row.secretaria : (currentInMap?.secretaria || dbIdent?.secretaria || null);
      const situacao = !shouldPreserve(row.situacao) ? row.situacao : (currentInMap?.situacao || dbIdent?.situacao || null);
      const tipo_servidor = !shouldPreserve(row.tipo_servidor) ? row.tipo_servidor : (currentInMap?.tipo_servidor || dbIdent?.tipo_servidor || null);
      const margem_emprestimo_total = !shouldPreserve(row.margem_emprestimo_total) ? row.margem_emprestimo_total : (currentInMap?.margem_emprestimo_total ?? dbIdent?.margem_emprestimo_total ?? null);
      const margem_emprestimo_disponivel = !shouldPreserve(row.margem_emprestimo_disponivel) ? row.margem_emprestimo_disponivel : (currentInMap?.margem_emprestimo_disponivel ?? dbIdent?.margem_emprestimo_disponivel ?? null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        secretaria,
        situacao,
        tipo_servidor,
        margem_emprestimo_total,
        margem_emprestimo_disponivel,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_ba_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas BA: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const baMarginKeys = ['margem_emprestimo_total', 'margem_emprestimo_disponivel'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, baMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('governo_ba_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processGovernoAmChunk = async (chunk: Record<string, unknown>[], currentBatchId: string) => {
    const normalizedRows = chunk.map(row => {
      const normRow = normalizeRowKeys(row as Record<string, string | undefined>);
      return {
        cpf: normalizeCPF(normRow.cpf || ""),
        nome: normalizeText(normRow.nome || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || normRow.nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || normRow.identificacao || ""),
        orgao: normalizeText(normRow.orgao || "GOVERNO DO AMAZONAS"),
        secretaria: normalizeText(normRow.secretaria || normRow.lotacao || ""),
        cargo: normalizeText(normRow.cargo || normRow.funcao || ""),
        situacao: normalizeText(normRow.situacao || normRow.situacao_funcional || normRow.vinculo || normRow.tipo_vinculo || ""),
        tipo_servidor: normalizeText(normRow.tipo_servidor || normRow.tipo || ""),
        margem_consignavel: normalizeMoney(normRow.margem_consignavel || normRow.margem_emprestimo_disponivel || normRow.margem_emprestimo || normRow.margem_disponivel || normRow.margem_liquida || normRow.margem_35 || ""),
        margem_cartao: normalizeMoney(normRow.margem_cartao || normRow.margem_cartao_consignado || normRow.margem_liquida_cartao || normRow.cartao || normRow.margem_5 || ""),
        margem_cartao_beneficio: normalizeMoney(normRow.margem_cartao_beneficio || normRow.margem_beneficio || normRow.cartao_beneficio || ""),
        margem_cartao_beneficio_saque: normalizeMoney(normRow.margem_cartao_beneficio_saque || normRow.margem_saque || normRow.saque || normRow.margem_beneficio_saque || ""),
        telefone_1: normalizePhone(normRow.telefone || normRow.telefone1 || normRow.telefone_1 || ""),
        telefone_2: normalizePhone(normRow.telefone2 || normRow.telefone_2 || ""),
        telefone_3: normalizePhone(normRow.telefone3 || normRow.telefone_3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_am_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = row.data_nascimento || ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_am_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_am_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes AM: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_am_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId || !row.matricula) return;

      const key = `${clientId}_${row.matricula}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const secretaria = !shouldPreserve(row.secretaria) ? row.secretaria : (currentInMap?.secretaria || dbIdent?.secretaria || null);
      const cargo = !shouldPreserve(row.cargo) ? row.cargo : (currentInMap?.cargo || dbIdent?.cargo || null);
      const situacao = !shouldPreserve(row.situacao) ? row.situacao : (currentInMap?.situacao || dbIdent?.situacao || null);
      const tipo_servidor = !shouldPreserve(row.tipo_servidor) ? row.tipo_servidor : (currentInMap?.tipo_servidor || dbIdent?.tipo_servidor || null);
      const margem_consignavel = !shouldPreserve(row.margem_consignavel) ? row.margem_consignavel : (currentInMap?.margem_consignavel ?? dbIdent?.margem_consignavel ?? null);
      const margem_cartao = !shouldPreserve(row.margem_cartao) ? row.margem_cartao : (currentInMap?.margem_cartao ?? dbIdent?.margem_cartao ?? null);
      const margem_cartao_beneficio = !shouldPreserve(row.margem_cartao_beneficio) ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? dbIdent?.margem_cartao_beneficio ?? null);
      const margem_cartao_beneficio_saque = !shouldPreserve(row.margem_cartao_beneficio_saque) ? row.margem_cartao_beneficio_saque : (currentInMap?.margem_cartao_beneficio_saque ?? dbIdent?.margem_cartao_beneficio_saque ?? null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula: row.matricula,
        orgao,
        secretaria,
        cargo,
        situacao,
        tipo_servidor,
        margem_consignavel,
        margem_cartao,
        margem_cartao_beneficio,
        margem_cartao_beneficio_saque,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_am_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas AM: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const amMarginKeys = ['margem_consignavel', 'margem_cartao', 'margem_cartao_beneficio', 'margem_cartao_beneficio_saque'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, amMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('governo_am_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processGovernoCeChunk = async (chunk: Record<string, unknown>[], currentBatchId: string) => {
    const normalizedRows = chunk.map(row => {
      const normRow = normalizeRowKeys(row as Record<string, string | undefined>);
      return {
        cpf: normalizeCPF(normRow.cpf || ""),
        nome: normalizeText(normRow.nome || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || normRow.nascimento || ""),
        salario: normalizeMoney(normRow.salario || normRow.renda || normRow.remuneracao || normRow.vencimentos || ""),
        orgao: normalizeText(normRow.orgao || "GOVERNO DO CEARÁ"),
        secretaria: normalizeText(normRow.secretaria || normRow.lotacao || ""),
        vinculo: normalizeText(normRow.vinculo || normRow.tipo_vinculo || normRow.situacao || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || normRow.telefone1 || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || normRow.telefone2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || normRow.telefone3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_ce_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = row.data_nascimento || ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_ce_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_ce_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes CE: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_ce_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [i.cliente_id as string, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId) return;

      const key = clientId;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const secretaria = !shouldPreserve(row.secretaria) ? row.secretaria : (currentInMap?.secretaria || dbIdent?.secretaria || null);
      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);
      const salario = !shouldPreserve(row.salario) ? row.salario : (currentInMap?.salario ?? dbIdent?.salario ?? null);

      identMap.set(key, {
        cliente_id: clientId,
        salario,
        orgao,
        secretaria,
        vinculo,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_ce_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id' });
    });

    if (identErr) throw new Error(`Erro ao salvar vínculos CE: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const ceMarginKeys = ['salario'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, ceMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('governo_ce_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const processGovernoRoChunk = async (chunk: Record<string, unknown>[], currentBatchId: string) => {
    const normalizedRows = chunk.map(row => {
      const normRow = normalizeRowKeys(row as Record<string, string | undefined>);
      return {
        cpf: normalizeCPF(normRow.cpf || ""),
        nome: normalizeText(normRow.nome || ""),
        data_nascimento: normalizeDate(normRow.data_nascimento || normRow.data_de_nascimento || normRow.nascimento || ""),
        matricula: normalizeText(normRow.matricula || normRow.numero_matricula || normRow.identificacao || ""),
        orgao: normalizeText(normRow.orgao || "GOVERNO DE RONDÔNIA"),
        secretaria: normalizeText(normRow.secretaria || normRow.lotacao || ""),
        cargo: normalizeText(normRow.cargo || normRow.funcao || ""),
        vinculo: normalizeText(normRow.vinculo || normRow.tipo_vinculo || normRow.situacao || normRow.situacao_funcional || ""),
        salario: normalizeMoney(normRow.salario || normRow.renda || normRow.remuneracao || normRow.vencimentos || ""),
        margem_emprestimo: normalizeMoney(normRow.margem_emprestimo || normRow.margem_consignavel || normRow.margem_disponivel || normRow.margem_liquida || normRow.margem_35 || ""),
        margem_cartao: normalizeMoney(normRow.margem_cartao || normRow.margem_cartao_consignado || normRow.margem_liquida_cartao || normRow.cartao || normRow.margem_5 || ""),
        margem_cartao_beneficio: normalizeMoney(normRow.margem_cartao_beneficio || normRow.margem_beneficio || normRow.cartao_beneficio || ""),
        telefone_1: normalizePhone(normRow.telefone_1 || normRow.telefone || normRow.telefone1 || ""),
        telefone_2: normalizePhone(normRow.telefone_2 || normRow.telefone2 || ""),
        telefone_3: normalizePhone(normRow.telefone_3 || normRow.telefone3 || "")
      };
    }).filter(r => r.cpf && r.cpf.length > 0);

    if (normalizedRows.length === 0) return;

    const cpfs = Array.from(new Set(normalizedRows.map(r => r.cpf)));
    const existingClientsRaw = await fetchInBatches<Record<string, unknown>>('governo_ro_clientes', 'cpf', cpfs);
    const existingClientsMap = new Map(existingClientsRaw.map(c => [c.cpf as string, c]));

    const shouldPreserve = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return true;
      const v = String(val).trim();
      return v === "" || v === "0" || v === "0.0" || v === "0,0" || v === "0,00" || v === "0.00";
    };

    const clientMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const dbClient = existingClientsMap.get(row.cpf) as Record<string, unknown> | undefined;
      const existingInMap = clientMap.get(row.cpf);

      const existingName = (existingInMap?.nome as string | undefined) || (dbClient?.nome as string | undefined);
      let nome: string;
      const dbNameUpper = String(existingName ?? "").toUpperCase().trim();
      const isDbNameMockOrEmpty = !existingName || 
                             dbNameUpper === "" || 
                             dbNameUpper === "MOCK" || 
                             dbNameUpper.includes("MOCK") || 
                             dbNameUpper.includes("NAO INFORMADO") || 
                             dbNameUpper.includes("NÃO INFORMADO");

      if (isDbNameMockOrEmpty) {
        nome = !shouldPreserve(row.nome) ? row.nome : (existingName || 'NAO INFORMADO');
      } else {
        nome = existingName;
      }

      const data_nascimento = row.data_nascimento || ((existingInMap?.data_nascimento || dbClient?.data_nascimento || null) as string | null);
      const telefone_1 = !shouldPreserve(row.telefone_1) ? row.telefone_1 : ((existingInMap?.telefone_1 || dbClient?.telefone_1 || null) as string | null);
      const telefone_2 = !shouldPreserve(row.telefone_2) ? row.telefone_2 : ((existingInMap?.telefone_2 || dbClient?.telefone_2 || null) as string | null);
      const telefone_3 = !shouldPreserve(row.telefone_3) ? row.telefone_3 : ((existingInMap?.telefone_3 || dbClient?.telefone_3 || null) as string | null);

      clientMap.set(row.cpf, {
        cpf: row.cpf,
        nome,
        data_nascimento,
        telefone_1,
        telefone_2,
        telefone_3,
        updated_at: new Date().toISOString()
      });
    });

    const loteNowIso = new Date().toISOString();
    const newClientCpfs = new Set<string>();
    const phoneChangedCpfs = new Set<string>();
    const clientRows = Array.from(clientMap.values()).map((row) => {
      const cpf = row.cpf as string;
      const track = applyClientLoteTracking('governo_ro_clientes', row, existingClientsMap.get(cpf), loteNowIso);
      if (track === 'NOVO_CLIENTE') newClientCpfs.add(cpf);
      if (track === 'TELEFONE') phoneChangedCpfs.add(cpf);
      return row;
    });
    const { data: clientsData, error: clientErr } = await upsertClientsWithTracking('governo_ro_clientes', clientRows, 'cpf', 'id, cpf');

    if (clientErr || !clientsData) throw new Error(`Erro ao garantir clientes RO: ${clientErr?.message}`);

    const cpfToClientId = new Map<string, string>((clientsData as {id: string, cpf: string}[]).map((c) => [c.cpf, c.id]));

    const clientIds = Array.from(cpfToClientId.values());
    const existingIdentsRaw = await fetchInBatches<Record<string, unknown>>('governo_ro_matriculas', 'cliente_id', clientIds);
    const existingIdentsMap = new Map(existingIdentsRaw.map(i => [`${i.cliente_id}_${i.matricula || ''}`, i]));

    const identMap = new Map<string, Record<string, unknown>>();
    normalizedRows.forEach(row => {
      const clientId = cpfToClientId.get(row.cpf);
      if (!clientId) return;

      const key = `${clientId}_${row.matricula || ''}`;
      const dbIdent = existingIdentsMap.get(key) as Record<string, unknown> | undefined;
      const currentInMap = identMap.get(key);

      const matricula = !shouldPreserve(row.matricula) ? row.matricula : (currentInMap?.matricula || dbIdent?.matricula || null);
      const orgao = !shouldPreserve(row.orgao) ? row.orgao : (currentInMap?.orgao || dbIdent?.orgao || null);
      const secretaria = !shouldPreserve(row.secretaria) ? row.secretaria : (currentInMap?.secretaria || dbIdent?.secretaria || null);
      const cargo = !shouldPreserve(row.cargo) ? row.cargo : (currentInMap?.cargo || dbIdent?.cargo || null);
      const vinculo = !shouldPreserve(row.vinculo) ? row.vinculo : (currentInMap?.vinculo || dbIdent?.vinculo || null);
      const salario = !shouldPreserve(row.salario) ? row.salario : (currentInMap?.salario ?? dbIdent?.salario ?? null);
      const margem_emprestimo = !shouldPreserve(row.margem_emprestimo) ? row.margem_emprestimo : (currentInMap?.margem_emprestimo ?? dbIdent?.margem_emprestimo ?? null);
      const margem_cartao = !shouldPreserve(row.margem_cartao) ? row.margem_cartao : (currentInMap?.margem_cartao ?? dbIdent?.margem_cartao ?? null);
      const margem_cartao_beneficio = !shouldPreserve(row.margem_cartao_beneficio) ? row.margem_cartao_beneficio : (currentInMap?.margem_cartao_beneficio ?? dbIdent?.margem_cartao_beneficio ?? null);

      identMap.set(key, {
        cliente_id: clientId,
        matricula,
        orgao,
        secretaria,
        cargo,
        vinculo,
        salario,
        margem_emprestimo,
        margem_cartao,
        margem_cartao_beneficio,
        updated_at: new Date().toISOString()
      });
    });

    const identRows = Array.from(identMap.values());
    const { error: identErr } = await withRetry(async () => {
      return await supabase.from('governo_ro_matriculas')
        .upsert(identRows, { onConflict: 'cliente_id,matricula' });
    });

    if (identErr) throw new Error(`Erro ao salvar matrículas RO: ${identErr?.message}`);

    const newClientIds = new Set(Array.from(newClientCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const phoneChangedIds = new Set(Array.from(phoneChangedCpfs).map(c => cpfToClientId.get(c)!).filter(Boolean));
    const marginChangedIds = new Set<string>();
    const roMarginKeys = ['margem_emprestimo', 'margem_cartao', 'margem_cartao_beneficio'];
    for (const [key, identRow] of identMap.entries()) {
      const cid = identRow.cliente_id as string;
      if (!cid || newClientIds.has(cid)) continue;
      if (hasMarginValuesChanged(existingIdentsMap.get(key), identRow, roMarginKeys)) {
        marginChangedIds.add(cid);
      }
    }
    await markMarginUpdatesBatch('governo_ro_clientes', 'id', marginChangedIds, phoneChangedIds, newClientIds, loteNowIso);
  };

  const handleStartImport = async () => {
    console.log("Botão 'Iniciar Importação' clicado");
    setImportError(null);
    if (!selectedFile) {
      setImportError("Por favor, selecione um arquivo CSV primeiro.");
      return;
    }

    try {
      const { data: { session } } = await withRetry(async () => {
        return await supabase.auth.getSession();
      });
      console.log("Sessão atual:", session ? `Usuário: ${session.user.email}` : "Nenhuma sessão encontrada");
      
      if (!session) {
        setImportError("Sua sessão expirou. Por favor, faça login novamente.");
        router.replace("/auth/login");
        return;
      }

      // Validação de cabeçalhos (Trava de segurança via FileReader Slice anti-permission-lock)
      const readHeaders = (): Promise<string[]> => {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            const text = e.target?.result as string;
            const firstLine = text.split(/\r?\n/)[0] || "";
            
            // Detecta delimitador e faz o parsing
            const parseResult = Papa.parse<string[]>(firstLine, { header: false });
            let headers = parseResult.data[0] || [];
            
            if (headers.length === 1 && headers[0].includes(';')) {
              headers = headers[0].split(';');
            }
            resolve(headers);
          };
          reader.onerror = () => {
            resolve([]);
          };
          const blob = selectedFile.slice(0, 10240); // Slice super rápido de 10KB
          reader.readAsText(blob, "ISO-8859-1");
        });
      };

      const headers = await readHeaders();
      console.log(`[VALIDAÇÃO] Cabeçalhos encontrados para ${type}:`, headers);

      const isModelValid = checkRequiredHeaders(headers, type);
      if (!isModelValid) {
        setImportError(`O arquivo selecionado não corresponde ao modelo ${type}. Por favor, selecione a origem correta ou verifique o arquivo.`);
        return;
      }

      // Create real batch in DB
      console.log("Criando registro de lote no Supabase...");
      const { data: batchData, error: batchError } = await withRetry(async () => {
        return await supabase
          .from('lotes')
          .insert({
            descricao: description || "LOTE SEM DESCRIÇÃO",
            tipo: type,
            status: "PROCESSING",
            progresso: 0,
            total_linhas: "0",
            user_id: session.user.id
          })
          .select()
          .single();
      });

      if (batchError) {
        console.error("Erro crítico ao criar lote (Detalhes):", {
          code: batchError.code,
          message: batchError.message,
          details: batchError.details,
          hint: batchError.hint,
          userId: session.user.id
        });
        setImportError(`ERRO SUPABASE (${batchError.code}): ${batchError.message}. Verifique se o RLS está desativado no SQL Editor.`);
        setIsImporting(false);
        return;
      }

      console.log("Lote criado com sucesso:", batchData);
      const currentBatch = batchData as Batch;
      setBatchList(prev => [currentBatch, ...prev]);
      setIsImporting(true);
      setDescription("");

      /* // Nova regra: Se for modelo CONTRATOS, apaga todos os dados de 'itens_credito' antes de importar
      if (type === "CONTRATOS") {
        setCleaningLog(["Limpando base de contratos anterior..."]);
        const { error: deleteError } = await withRetry(async () => {
          // Para deletar tudo no Supabase/Postgres via API, precisamos de um filtro que pegue tudo
          return await supabase
            .from('itens_credito')
            .delete()
            .neq('numero_contrato', '_DELETE_ALL_'); 
        });

        if (deleteError) {
          console.error("Erro ao limpar tabela itens_credito:", deleteError);
          setImportError(`Erro ao limpar base de contratos: ${deleteError.message}`);
          setIsImporting(false);
          return;
        }
        console.log("Tabela itens_credito limpa com sucesso.");
        setCleaningLog(["Base de contratos limpa. Iniciando importação..."]);
      }*/

      let processedCount = 0;

      Papa.parse(selectedFile, {
        header: true,
        skipEmptyLines: true,
        encoding: "ISO-8859-1", 
        chunkSize: 1024 * 256, // Reduzido para 256KB para máxima estabilidade em conexões lentas
        chunk: async (results, parser) => {
          parser.pause();
          
          console.log(`[PAPA] Chunk lido: ${results.data.length} linhas.`);
          if (results.data.length > 0) {
            console.log("[PAPA] Exemplo da primeira linha:", results.data[0]);
          }

          try {
            // Processamento do chunk com mecanismo de retentativa
            await withRetry(async () => {
              if (type === "SIAPE") {
                await processSiapeChunk(results.data);
              } else if (type === "CONTRATOS") {
                await processContratosChunk(results.data);
              } else if (type === "GOVERNO_SP") {
                await processGovernoSpChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_SP") {
                await processPrefeituraSpChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_PI") {
                await processGovernoPiChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_MA") {
                await processGovernoMaChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_RR") {
                await processGovernoRrChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_RJ") {
                await processGovernoRjChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_SANTO_ANDRE") {
                await processPrefeituraSantoAndreChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_PONTA_GROSSA") {
                await processPrefeituraPontaGrossaChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_FOZ_DO_IGUACU") {
                await processPrefeituraFozDoIguacuChunk(results.data, currentBatch.id);
              } else if (type === "AMAZON_PREV") {
                await processAmazonPrevChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_CONTAGEM") {
                await processPrefeituraContagemChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_MG") {
                await processGovernoMgChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_MS") {
                await processGovernoMsChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_NATAL") {
                await processPrefeituraNatalChunk(results.data, currentBatch.id);
              } else if (type === "PREFEITURA_PORTO_VELHO") {
                await processPrefeituraPortoVelhoChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_BA") {
                await processGovernoBaChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_AM") {
                await processGovernoAmChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_CE") {
                await processGovernoCeChunk(results.data, currentBatch.id);
              } else if (type === "GOVERNO_RO") {
                await processGovernoRoChunk(results.data, currentBatch.id);
              }
            });
            
            processedCount += results.data.length;
            const progress = Math.min(99, Math.floor((results.meta.cursor / selectedFile.size) * 100));
            
            // Update UI
            setBatchList(prev => prev.map(b => 
              b.id === currentBatch.id ? { ...b, progresso: progress, total_linhas: processedCount.toLocaleString('pt-BR') } : b
            ));

            // Update DB (Opcional a cada chunk, podemos espaçar se for muito pesado)
            if (processedCount % 5000 === 0 || results.data.length < 100) {
              await withRetry(async () => {
                return await supabase
                  .from('lotes')
                  .update({ progresso: progress, total_linhas: processedCount.toLocaleString('pt-BR') })
                  .eq('id', currentBatch.id);
              });
            }

            setCleaningLog([`Processando: ${processedCount} linhas...`]);
            
            // Delay vital para o Main Thread e para o Nginx/Kong não "cansar" da conexão
            // Aumentado ligeiramente para garantir responsividade da UI
            await new Promise(resolve => setTimeout(resolve, 800));

          } catch (error: unknown) {
            const err = error as { message?: string; details?: string };
            const errorMsg = err?.message || err?.details || (typeof err === 'object' ? JSON.stringify(err) : String(err));
            console.error("[IMPORT] Erro fatal no chunk:", errorMsg, err);
            setCleaningLog(prev => [...prev, `ERRO NO CHUNK: ${errorMsg}`]);
            throw error; // Re-throw para o PapaParse lidar se necessário
          }
          
          parser.resume();
        },
        complete: async () => {
          // Final update in DB
          try {
            await withRetry(async () => {
              return await supabase
                .from('lotes')
                .update({ 
                  status: "COMPLETED", 
                  progresso: 100, 
                  total_linhas: processedCount.toLocaleString('pt-BR'),
                  updated_at: new Date().toISOString()
                })
                .eq('id', currentBatch.id);
            });

            // Trigger background refresh of the specific search base (Optimized Split Tables)
            // We map the import type to its corresponding refresh function
            let rpcFunctionName = 'refresh_all_base_consultas'; // Fallback if type is not recognized
            if (type === 'SIAPE' || type === 'CONTRATOS') {
              rpcFunctionName = 'refresh_base_consulta_siape';
            } else if (type === 'GOVERNO_SP') {
              rpcFunctionName = 'refresh_base_consulta_governo_sp';
            } else if (type === 'PREFEITURA_SP') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_sp';
            } else if (type === 'GOVERNO_PI') {
              rpcFunctionName = 'refresh_base_consulta_governo_pi';
            } else if (type === 'GOVERNO_MA') {
              rpcFunctionName = 'refresh_base_consulta_governo_ma';
            } else if (type === 'GOVERNO_RR') {
              rpcFunctionName = 'refresh_base_consulta_governo_rr';
            } else if (type === 'GOVERNO_RJ') {
              rpcFunctionName = 'refresh_base_consulta_governo_rj';
            } else if (type === 'PREFEITURA_SANTO_ANDRE') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_santo_andre';
            } else if (type === 'PREFEITURA_PONTA_GROSSA') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_ponta_grossa';
            } else if (type === 'PREFEITURA_FOZ_DO_IGUACU') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_foz_do_iguacu';
            } else if (type === 'AMAZON_PREV') {
              rpcFunctionName = 'refresh_base_consulta_amazon_prev';
            } else if (type === 'PREFEITURA_CONTAGEM') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_contagem';
            } else if (type === 'GOVERNO_MG') {
              rpcFunctionName = 'refresh_base_consulta_governo_mg';
            } else if (type === 'GOVERNO_MS') {
              rpcFunctionName = 'refresh_base_consulta_governo_ms';
            } else if (type === 'PREFEITURA_NATAL') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_natal';
            } else if (type === 'PREFEITURA_PORTO_VELHO') {
              rpcFunctionName = 'refresh_base_consulta_prefeitura_porto_velho';
            } else if (type === 'GOVERNO_BA') {
              rpcFunctionName = 'refresh_base_consulta_governo_ba';
            } else if (type === 'GOVERNO_AM') {
              rpcFunctionName = 'refresh_base_consulta_governo_am';
            } else if (type === 'GOVERNO_CE') {
              rpcFunctionName = 'refresh_base_consulta_governo_ce';
            } else if (type === 'GOVERNO_RO') {
              rpcFunctionName = 'refresh_base_consulta_governo_ro';
            }

            console.log(`Disparando atualização rápida da tabela correspondente: ${rpcFunctionName}`);

            // We don't await this to avoid UI blocking if it takes too long
            supabase.rpc(rpcFunctionName).then(({ data, error }) => {
              if (error) {
                // Se der timeout, avisamos que continuará processando
                console.warn(`A atualização da tabela ${rpcFunctionName} pode ter ultrapassado o tempo limite, mas deve continuar no servidor:`, error);
              } else {
                console.log(`Tabela ${rpcFunctionName} atualizada com sucesso:`, data);
              }
            }).catch(err => {
              console.warn(`Erro ao disparar refresh da base ${rpcFunctionName} (Catch):`, err);
            });

          } catch (err) {
            console.error("Erro ao finalizar lote:", err);
          }

          setBatchList(prev => prev.map(b => 
            b.id === currentBatch.id ? { ...b, status: "COMPLETED", progresso: 100, total_linhas: processedCount.toLocaleString('pt-BR') } : b
          ));

          setIsImporting(false);
          setSelectedFile(null);
          setCleaningLog([]);
          fetchTotalBase();
        },
        error: async (error: Error) => {
          console.warn("Erro de parsing CSV:", error?.message || error);
          
          await withRetry(async () => {
            return await supabase
              .from('lotes')
              .update({ status: "FAILED", erro: error.message })
              .eq('id', currentBatch.id);
          });

          setBatchList(prev => prev.map(b => 
            b.id === currentBatch.id ? { ...b, status: "FAILED", erro: error.message } : b
          ));
          setIsImporting(false);
        }
      });
    } catch (err: unknown) {
      const error = err as Error;
      console.error("Erro inesperado na importação:", error);
      alert(`Erro inesperado: ${error.message}`);
      setIsImporting(false);
    }
  };

  const handleCancel = async (id: string) => {
    await withRetry(async () => {
      return await supabase
        .from('lotes')
        .update({ status: "CANCELLED" })
        .eq('id', id);
    });

    setBatchList(prev => prev.map(batch => 
      batch.id === id ? { ...batch, status: "CANCELLED" as const } : batch
    ));
  };

  const downloadCSV = (type: 'siape' | 'contratos' | 'governo_sp' | 'prefeitura_sp' | 'governo_pi' | 'governo_ma' | 'governo_rr' | 'governo_rj' | 'prefeitura_santo_andre' | 'prefeitura_ponta_grossa' | 'prefeitura_foz_do_iguacu' | 'prefeitura_contagem' | 'governo_mg' | 'governo_ms' | 'prefeitura_natal' | 'prefeitura_porto_velho' | 'governo_ba' | 'governo_am' | 'governo_ce' | 'governo_ro' | 'amazon_prev') => {
    let headers = "";
    let filename = "";

    if (type === 'siape') {
      headers = "cpf,nome,data_de_nascimento,telefone_1,telefone_2,telefone_3,matricula,orgao,situacao_funcional,salario,instituidor,regime_juridico,uf,saldo_70%,margem_35%,bruta_5,utilizada_5,liquida_5,beneficio_bruta_5,beneficio_utilizada_5,beneficio_liquida_5";
      filename = "modelo_siape.csv";
    } else if (type === 'contratos') {
      headers = "cpf,nome,uf,matricula,orgao,instituidor,banco,tipo,numero_do_contrato,parcela,prazo";
      filename = "modelo_contratos.csv";
    } else if (type === 'governo_sp') {
      headers = "cpf,nome,data_nascimento,identificação,data_nomeacao,lotacao,orgao,tipo_vinculo,mb_consignacoes,md_consignacoes,mb_cartao_credito,md_cartao_credito,mb_cartao_beneficio,md_cartao_beneficio,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_sp.csv";
    } else if (type === 'prefeitura_sp') {
      headers = "cpf,nome,data_nascimento,identificacao,data_nomeacao,lotacao,orgao,tipo_vinculo,mb_consignacoes,md_consignacoes,mb_cartao_beneficio,md_cartao_beneficio,telefone_1,telefone_2,telefone_3";
      filename = "modelo_prefeitura_sp.csv";
    } else if (type === 'governo_pi') {
      headers = "cpf,nome,matricula,vinculo,data_nascimento,telefone_1,telefone_2,telefone_3,orgao,margem_disponivel_emprestimo,margem_cartao_consignado,margem_cartao_beneficio";
      filename = "modelo_governo_pi.csv";
    } else if (type === 'governo_ma') {
      headers = "cpf,nome,matricula,vinculo,data_nascimento,telefone_1,telefone_2,telefone_3,orgao,margem_emprestimo_consignado,margem_cartao_consignado,margem_cartao_beneficio";
      filename = "modelo_governo_ma.csv";
    } else if (type === 'governo_rr') {
      headers = "cpf,nome,data_de_nascimento,matricula,origem,regime_contratacao,margem_emprestimo,margem_cartao,margem_cartao_beneficio,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_roraima.csv";
    } else if (type === 'governo_rj') {
      headers = "cpf,nome,data_de_nascimento,telefone,orgao,matricula";
      filename = "modelo_governo_rio_de_janeiro.csv";
    } else if (type === 'prefeitura_santo_andre') {
      headers = "cpf,nome,data_de_nascimento,telefone_1,telefone_2,telefone_3,orgao,matricula,vinculo,margem_bruta_cartao,margem_liquida_cartao";
      filename = "modelo_prefeitura_santo_andre.csv";
    } else if (type === 'prefeitura_ponta_grossa') {
      headers = "cpf,nome,idade,matricula,origem,situacao,vinculo,margem_total,margem_disponivel,telefone_1,telefone_2,telefone_3";
      filename = "modelo_prefeitura_ponta_grossa.csv";
    } else if (type === 'prefeitura_foz_do_iguacu') {
      headers = "cpf,nome,matricula,margem_total,margem_disponivel,margem_total_cartao,margem_disponivel_cartao,origem,vinculo,telefone_1,telefone_2,telefone_3";
      filename = "modelo_foz_do_iguacu.csv";
    } else if (type === 'prefeitura_contagem') {
      headers = "cpf,nome,data_de_nascimento,telefone_1,telefone_2,orgao,matricula,data_de_admissao,situacao_do_funcionario,margem_emprestimo_bruta,margem_emprestimo_liquida,margem_cartao_bruta,margem_cartao_liquida";
      filename = "modelo_prefeitura_contagem.csv";
    } else if (type === 'governo_mg') {
      headers = "cpf,nome,data_nascimento,telefone_1,telefone_2,orgao,matricula,margem_70,margem_emprestimo,cartao_credito,cartao_beneficio";
      filename = "modelo_governo_mg.csv";
    } else if (type === 'governo_ms') {
      headers = "cpf,nome,matricula,orgao,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_ms.csv";
    } else if (type === 'prefeitura_natal') {
      headers = "cpf,nome,matricula,vinculo,data_nascimento,orgao,margem_emprestimo_consignado,margem_cartao_consignado,margem_cartao_beneficio,telefone_1,telefone_2,telefone_3";
      filename = "modelo_prefeitura_natal.csv";
    } else if (type === 'prefeitura_porto_velho') {
      headers = "cpf,nome,matricula,vinculo,data_nascimento,telefone_1,telefone_2,convenio,margem_emprestimo,margem_cartao_consignado";
      filename = "modelo_prefeitura_porto_velho.csv";
    } else if (type === 'governo_ba') {
      headers = "cpf,nome,matricula,margem_emprestimo_total,margem_emprestimo_disponivel,orgao,secretaria,situacao,tipo_servidor,telefone";
      filename = "modelo_governo_bahia.csv";
    } else if (type === 'governo_am') {
      headers = "cpf,nome,data_nascimento,matricula,orgao,secretaria,cargo,situacao,margem_consignavel,margem_cartao,margem_cartao_beneficio,margem_cartao_beneficio_saque,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_amazonas.csv";
    } else if (type === 'governo_ce') {
      headers = "cpf,nome,data_nascimento,salario,orgao,secretaria,vinculo,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_ceara.csv";
    } else if (type === 'governo_ro') {
      headers = "cpf,nome,data_nascimento,matricula,orgao,secretaria,cargo,vinculo,salario,margem_emprestimo,margem_cartao,margem_cartao_beneficio,telefone_1,telefone_2,telefone_3";
      filename = "modelo_governo_rondonia.csv";
    } else if (type === 'amazon_prev') {
      headers = "cpf;nome;data_nascimento;matricula;orgao;lotacao;situacao_funcional;salario;margem;telefone_1;telefone_2";
      filename = "modelo_amazon_prev.csv";
    }
    
    const blob = new Blob([headers], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex-1 flex flex-col">
      <Header title="IMPORTAR LOTE" />
      
      <div className="p-4 lg:p-8 space-y-8 max-w-[1400px] mx-auto w-full">
        {/* Import Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <Card className="lg:col-span-2 card-shadow h-full">
            <CardContent className="p-6 space-y-6">
              <div className="space-y-4">
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                  Origem e descrição do lote <span className="text-red-500">*</span>
                </label>
                <div className="flex w-full">
                  <select 
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="h-[46px] pl-6 pr-10 rounded-l-xl border border-slate-100 bg-primary text-white text-[12px] font-bold focus:outline-none appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20fill%3D%22none%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20stroke%3D%22%23ffffff%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%221.5%22%20d%3D%22m6%208%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[position:right_0.8rem_center] bg-[size:1.5em_1.5em] bg-no-repeat min-w-[154px] hover:bg-primary/90 transition-colors cursor-pointer"
                  >
                    <option value="SIAPE">SIAPE</option>
                    <option value="CONTRATOS">CONTRATOS</option>
                    <option value="GOVERNO_SP">GOVERNO SP</option>
                    <option value="PREFEITURA_SP">PREFEITURA SP</option>
                    <option value="GOVERNO_PI">GOVERNO PIAUÍ</option>
                    <option value="GOVERNO_MA">GOVERNO MARANHÃO</option>
                    <option value="GOVERNO_RR">GOVERNO RORAIMA</option>
                    <option value="GOVERNO_RJ">GOVERNO RIO DE JANEIRO</option>
                    <option value="PREFEITURA_SANTO_ANDRE">PREFEITURA SANTO ANDRÉ</option>
                    <option value="PREFEITURA_PONTA_GROSSA">PREFEITURA DE PONTA GROSSA</option>
                    <option value="PREFEITURA_FOZ_DO_IGUACU">PREFEITURA DE FOZ DO IGUAÇU</option>
                    <option value="AMAZON_PREV">AMAZON PREV</option>
                    <option value="PREFEITURA_CONTAGEM">PREFEITURA CONTAGEM</option>
                    <option value="GOVERNO_MG">GOVERNO MINAS GERAIS</option>
                    <option value="GOVERNO_MS">GOVERNO MATO GROSSO DO SUL</option>
                    <option value="PREFEITURA_NATAL">PREFEITURA DE NATAL</option>
                    <option value="PREFEITURA_PORTO_VELHO">PREFEITURA PORTO VELHO</option>
                    <option value="GOVERNO_BA">GOVERNO BAHIA</option>
                    <option value="GOVERNO_AM">GOVERNO AMAZONAS</option>
                    <option value="GOVERNO_CE">GOVERNO CEARÁ</option>
                    <option value="GOVERNO_RO">GOVERNO RONDÔNIA</option>
                  </select>
                  <Input 
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Descrição opcional (ex: Servidores Estaduais)" 
                    className="flex-1 h-[46px] rounded-l-none rounded-r-xl border-l-0 text-[12px] bg-white"
                  />
                </div>
              </div>

              <div 
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files[0];
                  if (file && file.name.endsWith('.csv')) {
                    setSelectedFile(file);
                  }
                }}
                className={cn(
                  "border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center space-y-4 transition-all cursor-pointer hover:border-primary/50",
                  isDragging ? "border-primary bg-primary/5" : "border-slate-100 bg-slate-50/30",
                  selectedFile ? "border-emerald-200 bg-emerald-50/30" : ""
                )}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && file.name.endsWith('.csv')) {
                      setSelectedFile(file);
                    }
                  }}
                  accept=".csv"
                  className="hidden"
                />
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center shadow-sm">
                  {selectedFile ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-[12.5px] font-bold text-slate-700">
                    {selectedFile ? selectedFile.name : "Arraste seu arquivo CSV ou clique aqui"}
                  </p>
                  <p className="text-[8.5px] font-bold text-slate-400 uppercase tracking-widest">Apenas arquivos .csv são suportados</p>
                </div>
              </div>

              <div className="max-w-md mx-auto w-full space-y-3 pt-2">
                {importError && (
                  <div className="p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2 animate-in fade-in slide-in-from-top-1">
                    <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-tight leading-tight">
                      {importError}
                    </p>
                  </div>
                )}

                <Button 
                  onClick={handleStartImport}
                  disabled={!selectedFile || isImporting}
                  className="w-full h-12 bg-primary text-white text-[12px] font-bold uppercase tracking-widest shadow-lg shadow-slate-200 disabled:opacity-50"
                >
                  {isImporting ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4 mr-2" />
                  )}
                  {isImporting ? "Importando..." : "Iniciar Importação"}
                </Button>
                <p className="text-[8.5px] font-bold text-slate-400 text-center uppercase tracking-widest">Processamento em segundo plano</p>
              </div>
            </CardContent>
          </Card>

          <div className="h-full">
            <Card className="bg-slate-50/50 border border-slate-200 shadow-none card-shadow h-full">
              <CardContent className="p-6 space-y-4">
                <div className="flex gap-3">
                  <div className="w-8 h-8 bg-white rounded-full flex items-center justify-center flex-shrink-0">
                    <Info className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 leading-relaxed">
                    Certifique-se de que o arquivo segue o modelo padrão SharkConsig para evitar erros no processamento.
                  </p>
                </div>

                {(() => {
                  const importModelsList = [
                    { id: 'siape', title: 'MODELO SIAPE', subtitle: 'Dados Pessoais + Matrícula' },
                    { id: 'contratos', title: 'MODELO CONTRATOS', subtitle: 'Contratos Ativos' },
                    { id: 'governo_sp', title: 'MODELO GOVERNO SP', subtitle: 'Base Governo São Paulo' },
                    { id: 'prefeitura_sp', title: 'MODELO PREFEITURA SP', subtitle: 'Base Prefeitura São Paulo' },
                    { id: 'governo_pi', title: 'MODELO GOVERNO PIAUÍ', subtitle: 'Base Governo Piauí' },
                    { id: 'governo_ma', title: 'MODELO GOVERNO MARANHÃO', subtitle: 'Base Governo Maranhão' },
                    { id: 'governo_rr', title: 'MODELO GOVERNO RORAIMA', subtitle: 'Base Governo Roraima' },
                    { id: 'governo_rj', title: 'MODELO GOVERNO RIO DE JANEIRO', subtitle: 'Base Governo Rio de Janeiro' },
                    { id: 'prefeitura_santo_andre', title: 'MODELO PREFEITURA SANTO ANDRÉ', subtitle: 'Base Prefeitura Santo André' },
                    { id: 'prefeitura_ponta_grossa', title: 'MODELO PREFEITURA DE PONTA GROSSA', subtitle: 'Base Prefeitura de Ponta Grossa' },
                    { id: 'prefeitura_foz_do_iguacu', title: 'MODELO PREFEITURA DE FOZ DO IGUAÇU', subtitle: 'Base Prefeitura de Foz do Iguaçu' },
                    { id: 'amazon_prev', title: 'MODELO AMAZON PREV', subtitle: 'Base Amazon Prev' },
                    { id: 'prefeitura_contagem', title: 'MODELO PREFEITURA CONTAGEM', subtitle: 'Base Prefeitura Contagem' },
                    { id: 'governo_mg', title: 'MODELO GOVERNO MINAS GERAIS', subtitle: 'Base Governo de Minas Gerais' },
                    { id: 'governo_ms', title: 'MODELO GOVERNO MATO GROSSO DO SUL', subtitle: 'Base Governo de Mato Grosso do Sul' },
                    { id: 'prefeitura_natal', title: 'MODELO PREFEITURA DE NATAL', subtitle: 'Base Prefeitura de Natal' },
                    { id: 'prefeitura_porto_velho', title: 'MODELO PREFEITURA DE PORTO VELHO', subtitle: 'Base Prefeitura de Porto Velho' },
                    { id: 'governo_ba', title: 'MODELO GOVERNO BAHIA', subtitle: 'Base Governo da Bahia' },
                    { id: 'governo_am', title: 'MODELO GOVERNO AMAZONAS', subtitle: 'Base Governo do Amazonas' },
                    { id: 'governo_ce', title: 'MODELO GOVERNO CEARÁ', subtitle: 'Base Governo do Ceará' },
                    { id: 'governo_ro', title: 'MODELO GOVERNO RONDÔNIA', subtitle: 'Base Governo de Rondônia' },
                  ] as const;

                  const filteredModels = importModelsList.filter(m =>
                    m.title.toLowerCase().includes(modelSearch.toLowerCase()) ||
                    m.subtitle.toLowerCase().includes(modelSearch.toLowerCase())
                  );

                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Modelos de Importação</p>
                        <span className="text-[9px] font-bold text-slate-400">{filteredModels.length} de {importModelsList.length}</span>
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <Input
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Buscar modelo..."
                          className="h-8 pl-8 pr-3 text-[11px] bg-white border-slate-200"
                        />
                      </div>

                      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                        {filteredModels.map((model) => (
                          <button 
                            key={model.id}
                            onClick={() => downloadCSV(model.id)}
                            className="w-full flex items-center gap-3 p-3 bg-white rounded-lg border border-slate-100 hover:border-primary transition-all group"
                          >
                            <FileText className="w-5 h-5 text-slate-300 group-hover:text-primary flex-shrink-0" />
                            <div className="text-left">
                              <p className="text-[10px] font-bold text-slate-700">{model.title}</p>
                              <p className="text-[10px] text-slate-400">{model.subtitle}</p>
                            </div>
                          </button>
                        ))}
                        {filteredModels.length === 0 && (
                          <div className="p-4 text-center text-slate-400 text-[11px]">
                            Nenhum modelo encontrado
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-1 gap-6 mb-8 mt-4">
          <Card className="card-shadow bg-white overflow-hidden border border-slate-100/50">
            <CardContent className="p-0">
              <div className="flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-100">
                {/* Header/Info Section */}
                <div className="p-8 md:w-1/4 bg-slate-50/30 flex flex-col justify-center items-center text-center">
                  <div className="w-14 h-14 bg-white shadow-sm border border-slate-100 rounded-2xl flex items-center justify-center mb-4 group transition-all hover:scale-110">
                    <Users className="w-7 h-7 text-primary/40 transition-colors group-hover:text-primary" />
                  </div>
                  <div className="flex items-center gap-2 mb-1 justify-center">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">Clientes na Base</p>
                    <button 
                      onClick={handleRefreshTotal}
                      disabled={isRefreshingTotal}
                      className={cn(
                        "p-1 rounded-full hover:bg-white transition-all text-slate-400 hover:text-primary border border-transparent hover:border-slate-100 shadow-none hover:shadow-sm",
                        isRefreshingTotal && "animate-spin text-primary"
                      )}
                      title="Atualizar total"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
                    </button>
                  </div>
                  <p className="text-[14px] font-black text-slate-900 tracking-tighter">
                    {((totalBaseSiape || 0) + (totalBaseGovSP || 0) + (totalBasePMSP || 0) + (totalBaseGovPI || 0) + (totalBaseGovMA || 0) + (totalBaseGovRR || 0) + (totalBaseGovRJ || 0) + (totalBasePrefSa || 0) + (totalBasePrefContagem || 0) + (totalBaseGovMG || 0) + (totalBaseGovMS || 0) + (totalBasePrefNatal || 0) + (totalBasePrefPortoVelho || 0) + (totalBaseGovBA || 0) + (totalBaseGovAM || 0) + (totalBaseGovCE || 0) + (totalBaseGovRO || 0) + (totalBasePrefPontaGrossa || 0) + (totalBasePrefFozDoIguacu || 0) + (totalBaseAmazonPrev || 0)).toLocaleString('pt-BR')}
                  </p>
                </div>

                {/* Metrics Grid */}
                <div className="flex-1 p-8 bg-white">
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                    {/* SIAPE */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">SIAPE</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-primary transition-colors">
                        {totalBaseSiape.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOV SP */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV SP</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-emerald-600 transition-colors">
                        {totalBaseGovSP.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PMSP */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF SP</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-blue-600 transition-colors">
                        {totalBasePMSP.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOV PI */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV PI</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-purple-600 transition-colors">
                        {totalBaseGovPI.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOV MA */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV MA</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-orange-600 transition-colors">
                        {totalBaseGovMA.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO RR */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-cyan-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV RORAIMA</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-cyan-600 transition-colors">
                        {totalBaseGovRR.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO RJ */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-pink-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV RIO JANEIRO</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-pink-600 transition-colors">
                        {totalBaseGovRJ.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA SANTO ANDRÉ */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF SANTO ANDRÉ</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-violet-600 transition-colors">
                        {totalBasePrefSa.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA CONTAGEM */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF CONTAGEM</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-rose-600 transition-colors">
                        {totalBasePrefContagem.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO MG */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV MG</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-amber-600 transition-colors">
                        {totalBaseGovMG.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO MS */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV MS</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-teal-600 transition-colors">
                        {totalBaseGovMS.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA NATAL */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF NATAL</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-sky-600 transition-colors">
                        {totalBasePrefNatal.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA PORTO VELHO */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF PORTO VELHO</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-violet-600 transition-colors">
                        {totalBasePrefPortoVelho.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO BAHIA */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV BAHIA</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-indigo-600 transition-colors">
                        {totalBaseGovBA.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO AMAZONAS */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV AMAZONAS</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-emerald-700 transition-colors">
                        {totalBaseGovAM.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO CEARÁ */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-teal-600" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV CEARÁ</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-teal-700 transition-colors">
                        {totalBaseGovCE.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* GOVERNO RONDÔNIA */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">GOV RONDÔNIA</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-emerald-600 transition-colors">
                        {totalBaseGovRO.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA PONTA GROSSA */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF PONTA GROSSA</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-amber-700 transition-colors">
                        {totalBasePrefPontaGrossa.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* PREFEITURA FOZ DO IGUAÇU */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-teal-600" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">PREF FOZ DO IGUAÇU</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-teal-700 transition-colors">
                        {totalBasePrefFozDoIguacu.toLocaleString('pt-BR')}
                      </p>
                    </div>

                    {/* AMAZON PREV */}
                    <div className="space-y-1.5 group cursor-default">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-widest">AMAZON PREV</span>
                      </div>
                      <p className="text-xl font-black text-slate-900 tracking-tighter leading-none group-hover:text-emerald-700 transition-colors">
                        {totalBaseAmazonPrev.toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Table Section */}
        <Card className="card-shadow">
          <CardContent className="p-0">
            <div className="px-4 lg:px-8 py-6 lg:py-12 flex flex-col md:flex-row items-center justify-between gap-4 border-b border-slate-50">
              <div className="flex items-center gap-3 self-start">
                <div className="w-1 h-6 bg-primary rounded-full"></div>
                <h3 className="text-base font-bold text-slate-900">Lotes Importados</h3>
              </div>
              <div className="w-full md:w-80">
                <Input 
                  placeholder="Pesquisar por ID ou Descrição..." 
                  icon={<Search className="w-4 h-4" />}
                  className="h-9 text-[12px]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 border-b border-slate-50">
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest">Identificação</th>
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest">Convênio/Descrição</th>
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest">Data</th>
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest">Total</th>
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest">Status</th>
                    <th className="px-8 py-4 text-[8.5px] font-semibold text-slate-400 uppercase tracking-widest text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBatchList.map((batch) => (
                    <tr key={batch.id} className="border-b border-slate-50 hover:bg-slate-50/30 transition-colors group">
                      <td className="px-8 py-5 text-[12px] font-semibold text-slate-900">#{batch.id.slice(0, 6)}</td>
                      <td className="px-8 py-5">
                        <div className="flex items-center gap-3">
                          <span className={cn(
                            "px-2 py-1 text-[7.5px] font-bold text-white rounded uppercase tracking-tighter",
                            batch.tipo === "SIAPE" ? "bg-primary" : 
                            batch.tipo === "CONTRATOS" ? "bg-[#F59E0B]" : 
                            batch.tipo === "GOVERNO_SP" ? "bg-emerald-600" : 
                            batch.tipo === "PREFEITURA_SP" ? "bg-blue-600" : 
                            batch.tipo === "GOVERNO_PI" ? "bg-purple-600" : 
                            batch.tipo === "GOVERNO_MA" ? "bg-orange-600" : 
                            batch.tipo === "GOVERNO_RR" ? "bg-cyan-600" : 
                            batch.tipo === "GOVERNO_RJ" ? "bg-pink-600" : 
                            batch.tipo === "PREFEITURA_SANTO_ANDRE" ? "bg-violet-600" : 
                            batch.tipo === "PREFEITURA_PONTA_GROSSA" ? "bg-amber-600" : 
                            batch.tipo === "PREFEITURA_FOZ_DO_IGUACU" ? "bg-teal-600" : 
                            batch.tipo === "AMAZON_PREV" ? "bg-emerald-600" : 
                            batch.tipo === "PREFEITURA_CONTAGEM" ? "bg-rose-600" : 
                            batch.tipo === "GOVERNO_MG" ? "bg-amber-600" : 
                            batch.tipo === "GOVERNO_MS" ? "bg-teal-600" : 
                            batch.tipo === "PREFEITURA_NATAL" ? "bg-sky-600" :
                            batch.tipo === "PREFEITURA_PORTO_VELHO" ? "bg-violet-600" : "bg-cyan-600"
                          )}>
                            {batch.tipo === "GOVERNO_SP" ? "GOVERNO SP" : batch.tipo === "PREFEITURA_SP" ? "PREFEITURA SP" : batch.tipo === "GOVERNO_PI" ? "GOVERNO PI" : batch.tipo === "GOVERNO_MA" ? "GOVERNO MA" : batch.tipo === "GOVERNO_RR" ? "GOV RR" : batch.tipo === "GOVERNO_RJ" ? "GOV RJ" : batch.tipo === "PREFEITURA_SANTO_ANDRE" ? "PREF STO ANDRÉ" : batch.tipo === "PREFEITURA_PONTA_GROSSA" ? "PREF PONTA GROSSA" : batch.tipo === "PREFEITURA_FOZ_DO_IGUACU" ? "PREF FOZ DO IGUAÇU" : batch.tipo === "AMAZON_PREV" ? "AMAZON PREV" : batch.tipo === "PREFEITURA_CONTAGEM" ? "PREF CONTAGEM" : batch.tipo === "GOVERNO_MG" ? "GOV MG" : batch.tipo === "GOVERNO_MS" ? "GOV MS" : batch.tipo === "PREFEITURA_NATAL" ? "PREF NATAL" : batch.tipo === "PREFEITURA_PORTO_VELHO" ? "PREF PORTO VELHO" : batch.tipo}
                          </span>
                          <span className="text-[12px] font-semibold text-slate-600 uppercase">{batch.descricao}</span>
                        </div>
                      </td>
                      <td className="px-8 py-5 text-[12px] font-semibold text-slate-500">
                        {new Date(batch.created_at).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="px-8 py-5 text-[12px] font-bold text-slate-900">{batch.total_linhas}</td>
                      <td className="px-8 py-5">
                        {batch.status === "PROCESSING" ? (
                              <div className="space-y-2 min-w-[120px]">
                                <div className="flex items-center justify-between">
                                  <span className="text-[8.5px] font-bold text-primary uppercase tracking-widest">
                                    Processando...
                                  </span>
                                  <span className="text-[8.5px] font-bold text-primary">{batch.progresso}%</span>
                                </div>
                                <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                                  <div 
                                    className="h-full bg-primary transition-all duration-500" 
                                    style={{ width: `${batch.progresso}%` }}
                                  />
                                </div>
                                
                                {/* Performance-Optimized Cleaning Stages Display */}
                                {cleaningLog.length > 0 && (
                                  <div className="mt-2 p-1.5 bg-slate-50/50 rounded border border-slate-100/50 animate-in fade-in slide-in-from-top-1 duration-300">
                                    <div className="flex items-center gap-2">
                                      <Loader2 className="w-2.5 h-2.5 text-primary animate-spin" />
                                      <span className="text-[8px] font-bold text-slate-500 uppercase tracking-widest">
                                        {cleaningLog[0]}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                        ) : batch.status === "COMPLETED" ? (
                          <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 text-emerald-600 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            <span className="text-[8.5px] font-bold uppercase tracking-widest">COMPLETO</span>
                          </div>
                        ) : batch.status === "FAILED" ? (
                          <div className="inline-flex items-center gap-2 px-3 py-1 bg-red-50 text-red-600 rounded-full">
                            <AlertCircle className="w-3 h-3" />
                            <span className="text-[8.5px] font-bold uppercase tracking-widest">FALHA</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-50 text-slate-400 rounded-full">
                            <XCircle className="w-3 h-3" />
                            <span className="text-[8.5px] font-bold uppercase tracking-widest">CANCELADO</span>
                          </div>
                        )}
                      </td>
                      <td className="px-8 py-5 text-right">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          disabled={batch.status !== "PROCESSING"}
                          onClick={() => handleCancel(batch.id)}
                          className={cn(
                            "text-[8.5px] font-bold uppercase tracking-widest transition-colors",
                            batch.status === "PROCESSING" ? "text-red-500 hover:text-red-600 hover:bg-red-50" : "text-slate-300"
                          )}
                        >
                          Cancelar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-8 py-10 flex flex-col sm:flex-row items-center justify-between border-t border-slate-50 bg-slate-50/20 gap-4">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  Mostrando {((currentPage - 1) * itemsPerPage) + 1} a {Math.min(currentPage * itemsPerPage, batchList.length)} de {batchList.length} lotes
                </p>
                
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 rounded-lg border-slate-200 text-slate-400 hover:text-primary hover:border-primary/20 transition-all disabled:opacity-30"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  
                  <div className="flex items-center gap-1">
                    {(() => {
                      const pages = [];
                      const maxVisiblePages = 5;
                      let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
                      const endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
                      
                      if (endPage - startPage + 1 < maxVisiblePages) {
                        startPage = Math.max(1, endPage - maxVisiblePages + 1);
                      }

                      for (let i = startPage; i <= endPage; i++) {
                        pages.push(
                          <Button
                            key={i}
                            variant={currentPage === i ? "default" : "outline"}
                            size="icon"
                            className={cn(
                              "h-8 w-8 rounded-lg transition-all text-[10px] font-black tracking-widest",
                              currentPage === i 
                                ? "bg-primary text-white shadow-lg shadow-primary/20 border-primary" 
                                : "border-slate-200 text-slate-400 hover:text-primary hover:border-primary/20"
                            )}
                            onClick={() => handlePageChange(i)}
                          >
                            {i}
                          </Button>
                        );
                      }
                      return pages;
                    })()}
                  </div>

                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 rounded-lg border-slate-200 text-slate-400 hover:text-primary hover:border-primary/20 transition-all disabled:opacity-30"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
