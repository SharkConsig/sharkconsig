"use client"

import React, { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Header } from "@/components/layout/header"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/context/auth-context"
import { useSidebar } from "@/context/sidebar-context"
import { format, isBefore, isAfter, startOfDay } from "date-fns"
import { 
  Plus, 
  Trash2, 
  CheckCircle, 
  Clock, 
  AlertTriangle, 
  TrendingDown, 
  PiggyBank, 
  FileSpreadsheet, 
  Eraser, 
  Filter, 
  ChevronLeft, 
  ChevronRight,
  Eye,
  Loader2,
  Calendar,
  DollarSign,
  Pencil,
  Check,
  X,
  Settings2
} from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "react-hot-toast"
import ExcelJS from "exceljs"
import { saveAs } from "file-saver"

interface Bill {
  id: string
  fornecedor: string
  valor: number
  data_vencimento: string
  categoria: string
  status: "Pendente" | "Pago" | "Atrasado"
  observacoes?: string
  created_at: string
}

const DEFAULT_CATEGORIES = [
  "Sistemas / Softwares",
  "Aluguel / Infraestrutura",
  "Comissões / Repasses",
  "Salários / Pró-Labore",
  "Marketing / Tráfego",
  "Impostos / Contador",
  "Outros"
]

const CATEGORIES_STORAGE_KEY = "sharkconsig_bill_categories"

export default function ContasAPagarPage() {
  const { perfil, isAdmin, isDeveloper, isOperational } = useAuth()
  const router = useRouter()
  const { isCollapsed } = useSidebar()

  // Authorization Check
  useEffect(() => {
    if (perfil) {
      const allowedRoles = ["Administrador", "Desenvolvedor"]
      const roleStr = perfil?.role || ""
      const isAllowed = allowedRoles.some(role => roleStr.toLowerCase() === role.toLowerCase()) || isAdmin
      
      if (!isAllowed) {
        toast.error("Você não tem acesso a esta página de Contas a Pagar.")
        router.push("/")
      }
    }
  }, [perfil, isAdmin, router])

  const [bills, setBills] = useState<Bill[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // Filters state
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("TODOS")
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("TODOS")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")

  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES)

  // Add bill form state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [fornecedor, setFornecedor] = useState("")
  const [valor, setValor] = useState("")
  const [dataVencimento, setDataVencimento] = useState("")
  const [categoria, setCategoria] = useState(DEFAULT_CATEGORIES[0])
  const [observacoes, setObservacoes] = useState("")

  // Track Supabase table availability to avoid repeated failed queries if migration is pending
  const supabaseBillsTableRef = useRef<boolean | null>(null)
  const supabaseCategoriesTableRef = useRef<boolean | null>(null)

  // Category manager state
  const [isManagingCategories, setIsManagingCategories] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [editingCategoryOriginal, setEditingCategoryOriginal] = useState<string | null>(null)
  const [editingCategoryValue, setEditingCategoryValue] = useState("")

  // Save utility helper
  const saveBillsLocal = (newBills: Bill[]) => {
    setBills(newBills)
    if (typeof window !== "undefined") {
      localStorage.setItem("sharkconsig_bills", JSON.stringify(newBills))
      window.dispatchEvent(new Event("contas_pagar_updated"))
    }
  }

  const saveCategoriesLocal = (nextCats: string[]) => {
    setCategories(nextCats)
    if (typeof window !== "undefined") {
      localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(nextCats))
    }
  }

  // Load from local cache first and synchronize with Supabase
  useEffect(() => {
    let isMounted = true

    const normalizeOverdue = (list: Bill[]): { normalized: Bill[]; becameOverdueIds: string[] } => {
      const today = startOfDay(new Date())
      const becameOverdueIds: string[] = []
      const normalized = list.map((b) => {
        if (b.status === "Pendente" && b.data_vencimento) {
          const due = startOfDay(new Date(b.data_vencimento))
          if (!isNaN(due.getTime()) && isBefore(due, today)) {
            becameOverdueIds.push(b.id)
            return { ...b, status: "Atrasado" as const }
          }
        }
        return b
      })
      return { normalized, becameOverdueIds }
    }

    const loadInitialAndSync = async () => {
      let localCats: string[] = DEFAULT_CATEGORIES
      const storedCats = typeof window !== "undefined" ? localStorage.getItem(CATEGORIES_STORAGE_KEY) : null
      if (storedCats) {
        try {
          const parsedCats = JSON.parse(storedCats)
          if (Array.isArray(parsedCats) && parsedCats.length > 0) {
            const cleanCats = parsedCats.map((c) => String(c).trim()).filter(Boolean)
            if (cleanCats.length > 0) {
              localCats = cleanCats
              if (isMounted) {
                setCategories(cleanCats)
                setCategoria(cleanCats[0])
              }
            }
          }
        } catch (err) {
          console.error("Erro ao carregar categorias locais:", err)
        }
      } else if (typeof window !== "undefined") {
        localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(DEFAULT_CATEGORIES))
      }

      let localBills: Bill[] = []
      const storedBills = typeof window !== "undefined" ? localStorage.getItem("sharkconsig_bills") : null
      if (storedBills) {
        try {
          const parsed = JSON.parse(storedBills) as Bill[]
          if (Array.isArray(parsed)) {
            const { normalized } = normalizeOverdue(parsed)
            localBills = normalized
            if (isMounted) {
              setBills(normalized)
              localStorage.setItem("sharkconsig_bills", JSON.stringify(normalized))
            }
          }
        } catch (err) {
          console.error("Erro ao carregar contas a pagar locais:", err)
        }
      }

      try {
        const [billsRes, catsRes] = await Promise.all([
          supabase
            .from("financeiro_contas_a_pagar")
            .select("id, fornecedor, valor, data_vencimento, categoria, status, observacoes, created_at")
            .order("data_vencimento", { ascending: false }),
          supabase
            .from("financeiro_contas_a_pagar_categorias")
            .select("id, nome, ordem")
            .order("ordem", { ascending: true })
            .order("created_at", { ascending: true })
        ])

        if (!isMounted) return

        if (!billsRes.error && Array.isArray(billsRes.data)) {
          supabaseBillsTableRef.current = true
          const mappedBills: Bill[] = billsRes.data.map((r: any) => ({
            id: String(r.id),
            fornecedor: String(r.fornecedor || ""),
            valor: Number(r.valor || 0),
            data_vencimento: r.data_vencimento ? String(r.data_vencimento).slice(0, 10) : "",
            categoria: String(r.categoria || "Outros"),
            status: (r.status || "Pendente") as Bill["status"],
            observacoes: r.observacoes || "",
            created_at: r.created_at || new Date().toISOString()
          }))

          const alreadyMigratedBills =
            typeof window !== "undefined" && localStorage.getItem("sharkconsig_bills_migrated_v1") === "1"
          const dbBillIds = new Set(mappedBills.map((b) => b.id))
          const missingLocalBills = !alreadyMigratedBills
            ? localBills.filter((b) => !dbBillIds.has(b.id))
            : []

          if (missingLocalBills.length > 0) {
            const payload = missingLocalBills.map((b) => ({
              id: b.id,
              fornecedor: b.fornecedor,
              valor: Number(b.valor || 0),
              data_vencimento: b.data_vencimento,
              categoria: b.categoria,
              status: b.status,
              observacoes: b.observacoes || null,
              created_at: b.created_at || new Date().toISOString()
            }))
            const { error: migrateErr } = await supabase
              .from("financeiro_contas_a_pagar")
              .upsert(payload, { onConflict: "id" })
            if (migrateErr) {
              console.error("Erro ao migrar contas a pagar locais para o banco:", migrateErr.message)
            } else {
              if (typeof window !== "undefined") {
                localStorage.setItem("sharkconsig_bills_migrated_v1", "1")
              }
              toast.success(`${missingLocalBills.length} despesa(s) sincronizada(s) com o banco de dados!`)
            }
          } else if (typeof window !== "undefined" && billsRes.data.length > 0) {
            localStorage.setItem("sharkconsig_bills_migrated_v1", "1")
          }

          const combinedBills = [...mappedBills, ...missingLocalBills]
          if (combinedBills.length > 0) {
            const { normalized, becameOverdueIds } = normalizeOverdue(combinedBills)
            saveBillsLocal(normalized)

            if (becameOverdueIds.length > 0) {
              await supabase
                .from("financeiro_contas_a_pagar")
                .update({ status: "Atrasado" })
                .in("id", becameOverdueIds)
            }
          }
        } else if (billsRes.error) {
          supabaseBillsTableRef.current = false
          console.warn("Tabela financeiro_contas_a_pagar indisponível:", billsRes.error.message)
        }

        if (!catsRes.error && Array.isArray(catsRes.data)) {
          supabaseCategoriesTableRef.current = true
          const dbCats = catsRes.data.map((c: any) => String(c.nome).trim()).filter(Boolean)
          const alreadyMigratedCats =
            typeof window !== "undefined" && localStorage.getItem("sharkconsig_bill_categories_migrated_v1") === "1"
          const dbCatLower = new Set(dbCats.map((c) => c.toLowerCase()))
          const missingLocalCats = !alreadyMigratedCats
            ? localCats.filter((c) => !dbCatLower.has(c.toLowerCase()))
            : []

          if (missingLocalCats.length > 0) {
            const catPayload = missingLocalCats.map((nome, idx) => ({
              id: `cat-${dbCats.length + idx + 1}-${Date.now()}`,
              nome,
              ordem: dbCats.length + idx + 1
            }))
            const { error: catMigErr } = await supabase
              .from("financeiro_contas_a_pagar_categorias")
              .upsert(catPayload, { onConflict: "nome" })
            if (!catMigErr && typeof window !== "undefined") {
              localStorage.setItem("sharkconsig_bill_categories_migrated_v1", "1")
            }
          } else if (typeof window !== "undefined" && dbCats.length > 0) {
            localStorage.setItem("sharkconsig_bill_categories_migrated_v1", "1")
          }

          const finalCats = [...dbCats, ...missingLocalCats]
          if (finalCats.length > 0) {
            saveCategoriesLocal(finalCats)
            setCategoria((prev) => (finalCats.includes(prev) ? prev : finalCats[0]))
          }
        } else if (catsRes.error) {
          supabaseCategoriesTableRef.current = false
        }
      } catch (err) {
        console.error("Erro ao sincronizar Contas a Pagar com o banco de dados:", err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadInitialAndSync()
    return () => {
      isMounted = false
    }
  }, [])

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim()
    if (!trimmed) {
      toast.error("Informe o nome da nova categoria.")
      return
    }
    const alreadyExists = categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())
    if (alreadyExists) {
      toast.error("Essa categoria já existe.")
      return
    }
    const nextCats = [...categories, trimmed]
    saveCategoriesLocal(nextCats)
    setCategoria(trimmed)
    setNewCategoryName("")

    if (supabaseCategoriesTableRef.current !== false) {
      try {
        const { error } = await supabase.from("financeiro_contas_a_pagar_categorias").insert({
          id: `cat-${Date.now()}`,
          nome: trimmed,
          ordem: nextCats.length
        })
        if (error) {
          console.error("Erro ao salvar categoria no banco:", error.message)
          toast.error("Categoria salva localmente, mas houve falha ao gravar no banco.")
          return
        }
        supabaseCategoriesTableRef.current = true
      } catch (err) {
        console.error("Erro ao salvar categoria:", err)
      }
    }
    toast.success(`Categoria "${trimmed}" adicionada!`)
  }

  const handleStartEditCategory = (cat: string) => {
    setEditingCategoryOriginal(cat)
    setEditingCategoryValue(cat)
  }

  const handleSaveEditCategory = async () => {
    if (!editingCategoryOriginal) return
    const originalName = editingCategoryOriginal
    const trimmed = editingCategoryValue.trim()
    if (!trimmed) {
      toast.error("O nome da categoria não pode ficar vazio.")
      return
    }
    const duplicate = categories.some(
      (c) => c !== originalName && c.toLowerCase() === trimmed.toLowerCase()
    )
    if (duplicate) {
      toast.error("Já existe outra categoria com esse nome.")
      return
    }

    const nextCats = categories.map((c) => (c === originalName ? trimmed : c))
    saveCategoriesLocal(nextCats)

    if (categoria === originalName) {
      setCategoria(trimmed)
    }
    if (selectedCategoryFilter === originalName) {
      setSelectedCategoryFilter(trimmed)
    }

    const hasAffectedBills = bills.some((b) => b.categoria === originalName)
    if (hasAffectedBills) {
      const updatedBills = bills.map((b) =>
        b.categoria === originalName ? { ...b, categoria: trimmed } : b
      )
      saveBillsLocal(updatedBills)
    }

    setEditingCategoryOriginal(null)
    setEditingCategoryValue("")

    if (supabaseCategoriesTableRef.current !== false) {
      try {
        const { error: catErr } = await supabase
          .from("financeiro_contas_a_pagar_categorias")
          .update({ nome: trimmed })
          .eq("nome", originalName)
        if (catErr) {
          console.error("Erro ao atualizar categoria no banco:", catErr.message)
        }
        if (hasAffectedBills && supabaseBillsTableRef.current !== false) {
          await supabase
            .from("financeiro_contas_a_pagar")
            .update({ categoria: trimmed })
            .eq("categoria", originalName)
        }
      } catch (err) {
        console.error("Erro ao sincronizar edição de categoria:", err)
      }
    }
    toast.success("Categoria atualizada!")
  }

  const handleDeleteCategory = async (catToDelete: string) => {
    if (categories.length <= 1) {
      toast.error("É necessário manter pelo menos uma categoria.")
      return
    }
    const nextCats = categories.filter((c) => c !== catToDelete)
    saveCategoriesLocal(nextCats)
    if (categoria === catToDelete) {
      setCategoria(nextCats[0])
    }
    if (selectedCategoryFilter === catToDelete) {
      setSelectedCategoryFilter("TODOS")
    }
    if (editingCategoryOriginal === catToDelete) {
      setEditingCategoryOriginal(null)
      setEditingCategoryValue("")
    }

    if (supabaseCategoriesTableRef.current !== false) {
      try {
        const { error } = await supabase
          .from("financeiro_contas_a_pagar_categorias")
          .delete()
          .eq("nome", catToDelete)
        if (error) {
          console.error("Erro ao remover categoria no banco:", error.message)
        }
      } catch (err) {
        console.error("Erro ao excluir categoria:", err)
      }
    }
    toast.success(`Categoria "${catToDelete}" removida.`)
  }

  // Handle Form Submission
  const handleAddBill = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fornecedor || !valor || !dataVencimento) {
      toast.error("Preencha todos os campos obrigatórios.")
      return
    }

    const numValue = parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0
    if (numValue <= 0) {
      toast.error("O valor da conta deve ser maior do que zero.")
      return
    }

    const today = startOfDay(new Date())
    const due = startOfDay(new Date(dataVencimento))
    const calculatedStatus: "Pago" | "Pendente" | "Atrasado" = isBefore(due, today) ? "Atrasado" : "Pendente"

    const newBill: Bill = {
      id: `bill-${Date.now()}`,
      fornecedor,
      valor: numValue,
      data_vencimento: dataVencimento,
      categoria,
      status: calculatedStatus,
      observacoes,
      created_at: new Date().toISOString()
    }

    const updated = [newBill, ...bills]
    saveBillsLocal(updated)

    if (supabaseBillsTableRef.current !== false) {
      try {
        const { error } = await supabase.from("financeiro_contas_a_pagar").insert({
          id: newBill.id,
          fornecedor: newBill.fornecedor,
          valor: newBill.valor,
          data_vencimento: newBill.data_vencimento,
          categoria: newBill.categoria,
          status: newBill.status,
          observacoes: newBill.observacoes || null,
          created_at: newBill.created_at
        })
        if (error) {
          console.error("Erro ao salvar despesa no banco de dados:", error.message)
          toast.error("Despesa salva localmente, mas houve erro ao registrar no banco de dados.")
        } else {
          supabaseBillsTableRef.current = true
          toast.success("Conta a pagar registrada no banco de dados!")
        }
      } catch (err) {
        console.error("Erro ao inserir despesa:", err)
        toast.error("Falha ao sincronizar despesa com o banco.")
      }
    } else {
      toast.success("Conta a pagar registrada!")
    }

    setIsAddModalOpen(false)
    
    // Clear form
    setFornecedor("")
    setValor("")
    setDataVencimento("")
    setCategoria(categories[0] || DEFAULT_CATEGORIES[0])
    setObservacoes("")
    setIsManagingCategories(false)
    setEditingCategoryOriginal(null)
    setNewCategoryName("")
  }

  // Toggle paid status
  const handleToggleStatus = async (id: string) => {
    const target = bills.find((b) => b.id === id)
    if (!target) return

    const today = startOfDay(new Date())
    const due = target.data_vencimento ? startOfDay(new Date(target.data_vencimento)) : today
    const unpayStatus: "Pendente" | "Atrasado" = !isNaN(due.getTime()) && isBefore(due, today) ? "Atrasado" : "Pendente"
    const nextStatus: Bill["status"] = target.status === "Pago" ? unpayStatus : "Pago"

    const updated = bills.map((b) => (b.id === id ? { ...b, status: nextStatus } : b))
    saveBillsLocal(updated)

    if (supabaseBillsTableRef.current !== false) {
      try {
        const { error } = await supabase
          .from("financeiro_contas_a_pagar")
          .update({ status: nextStatus })
          .eq("id", id)
        if (error) {
          console.error("Erro ao atualizar status no banco:", error.message)
          toast.error("Erro ao atualizar status no banco de dados.")
          return
        }
      } catch (err) {
        console.error("Erro ao atualizar status:", err)
      }
    }
    toast.success("Status de pagamento atualizado!")
  }

  // Delete bill
  const handleDeleteBill = async (id: string) => {
    const updated = bills.filter(b => b.id !== id)
    saveBillsLocal(updated)

    if (supabaseBillsTableRef.current !== false) {
      try {
        const { error } = await supabase
          .from("financeiro_contas_a_pagar")
          .delete()
          .eq("id", id)
        if (error) {
          console.error("Erro ao remover despesa no banco:", error.message)
          toast.error("Erro ao remover despesa do banco de dados.")
          return
        }
      } catch (err) {
        console.error("Erro ao deletar despesa:", err)
      }
    }
    toast.success("Conta removida do painel.")
  }

  // Clear filters
  const handleClearFilters = () => {
    setSearchTerm("")
    setSelectedStatusFilter("TODOS")
    setSelectedCategoryFilter("TODOS")
    setStartDate("")
    setEndDate("")
    toast.success("Filtros limpos.")
  }

  // Filter bills
  const filteredBills = bills.filter(b => {
    const matchesSearch = b.fornecedor.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (b.observacoes && b.observacoes.toLowerCase().includes(searchTerm.toLowerCase()))
    const matchesStatus = selectedStatusFilter === "TODOS" || b.status === selectedStatusFilter
    const matchesCategory = selectedCategoryFilter === "TODOS" || b.categoria === selectedCategoryFilter

    const matchesDate = (() => {
      if (!startDate && !endDate) return true
      try {
        if (startDate && b.data_vencimento < startDate) return false
        if (endDate && b.data_vencimento > endDate) return false
      } catch (err) {
        return true
      }
      return true
    })()

    return matchesSearch && matchesStatus && matchesCategory && matchesDate
  })

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10
  const totalPages = Math.ceil(filteredBills.length / itemsPerPage)
  const paginatedBills = filteredBills.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  )

  // Calculations for cards
  const totalPendingSum = bills.filter(b => b.status === "Pendente" || b.status === "Atrasado").reduce((sum, b) => sum + b.valor, 0)
  const totalPaidSum = bills.filter(b => b.status === "Pago").reduce((sum, b) => sum + b.valor, 0)
  const totalOverdueSum = bills.filter(b => b.status === "Atrasado").reduce((sum, b) => sum + b.valor, 0)

  // Excel exporter
  const exportToExcel = async () => {
    if (filteredBills.length === 0) {
      toast.error("Nenhuma conta para exportar.")
      return
    }

    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet("Contas a Pagar")

    worksheet.columns = [
      { header: "Fornecedor / Favorecido", key: "fornecedor", width: 25 },
      { header: "Categoria", key: "categoria", width: 22 },
      { header: "Valor (R$)", key: "valor", width: 16 },
      { header: "Vencimento", key: "data_vencimento", width: 15 },
      { header: "Status", key: "status", width: 15 },
      { header: "Observações", key: "observacoes", width: 35 },
      { header: "Registrado em", key: "created_at", width: 20 }
    ]

    worksheet.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: "FFFFFF" } }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "1E293B" }
      }
      cell.alignment = { horizontal: "center", vertical: "middle" }
    })
    worksheet.getRow(1).height = 24

    filteredBills.forEach(b => {
      const row = worksheet.addRow({
        fornecedor: b.fornecedor,
        categoria: b.categoria,
        valor: b.valor,
        data_vencimento: format(new Date(b.data_vencimento), "dd/MM/yyyy"),
        status: b.status,
        observacoes: b.observacoes || "-",
        created_at: format(new Date(b.created_at), "dd/MM/yyyy")
      })
      row.getCell("valor").numFmt = '"R$"#,##0.00'
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
    saveAs(blob, `SharkConsig_Contas_a_Pagar_${format(new Date(), "yyyy-MM-dd")}.xlsx`)
    toast.success("Excel gerado e baixado!")
  }

  return (
    <div className="flex-1 flex flex-col">
      <Header title="CONTAS A PAGAR" />

      <main className={cn(
        "flex-1 p-4 lg:p-8 bg-slate-50/50 space-y-8 mx-auto w-full transition-all duration-300",
        isCollapsed ? "max-w-full lg:px-10" : "max-w-[1600px]"
      )}>

        {/* Action Button */}
        <div className="flex justify-end">
          <Button
            id="btn-add-expense-trigger"
            onClick={() => setIsAddModalOpen(true)}
            className="h-10 px-5 bg-[#171717] hover:bg-[#171717]/90 text-white text-[11px] font-black uppercase tracking-widest gap-1.5 cursor-pointer rounded-lg border-2 border-transparent"
          >
            <Plus className="w-4 h-4" />
            Lançar despesa
          </Button>
        </div>

        {/* Metrics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Total Pendente */}
          <Card id="card-pendente-pagar" className="card-shadow border border-slate-200 h-full relative transition-all hover:scale-[1.02] bg-white rounded-2xl shadow-sm">
            <CardContent className="p-5">
              <p className="text-[9px] font-bold text-[#171717] uppercase mb-1 h-6 leading-tight tracking-widest text-[#171717]/80">TOTAL EM ABERTO</p>
              <p className="text-[17px] font-black text-orange-600 tracking-tight mb-3">
                R$ {totalPendingSum.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <div className="flex items-center gap-2">
                <div className="bg-orange-600 px-2 py-0.5 rounded text-[10px] font-bold text-white min-w-[20px] flex justify-center shadow-sm">
                  {bills.filter(b => b.status === "Pendente" || b.status === "Atrasado").length}
                </div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">Contas pendentes</span>
              </div>
            </CardContent>
          </Card>

          {/* Total Vencido */}
          <Card id="card-atrasado-pagar" className="card-shadow border border-slate-200 h-full relative transition-all hover:scale-[1.02] bg-white rounded-2xl shadow-sm">
            <CardContent className="p-5">
              <p className="text-[9px] font-bold text-[#171717] uppercase mb-1 h-6 leading-tight tracking-widest text-[#171717]/80">TOTAL EM ATRASO</p>
              <p className="text-[17px] font-black text-rose-600 tracking-tight mb-3">
                R$ {totalOverdueSum.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <div className="flex items-center gap-2">
                <div className="bg-rose-600 px-2 py-0.5 rounded text-[10px] font-bold text-white min-w-[20px] flex justify-center shadow-sm">
                  {bills.filter(b => b.status === "Atrasado").length}
                </div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">Ação Imediata</span>
              </div>
            </CardContent>
          </Card>

          {/* Total Liquidado */}
          <Card id="card-pago-pagar" className="card-shadow border border-slate-200 h-full relative transition-all hover:scale-[1.02] bg-white rounded-2xl shadow-sm">
            <CardContent className="p-5">
              <p className="text-[9px] font-bold text-[#171717] uppercase mb-1 h-6 leading-tight tracking-widest text-[#171717]/80">TOTAL PAGO MTD</p>
              <p className="text-[17px] font-black text-emerald-600 tracking-tight mb-3">
                R$ {totalPaidSum.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <div className="flex items-center gap-2">
                <div className="bg-emerald-600 px-2 py-0.5 rounded text-[10px] font-bold text-white min-w-[20px] flex justify-center shadow-sm">
                  {bills.filter(b => b.status === "Pago").length}
                </div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">Compromissos quitados</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters Card */}
        <Card id="card-pagar-filters" className="card-shadow border border-slate-200 bg-white relative transition-all hover:scale-[1.02] rounded-2xl shadow-sm overflow-hidden">
          <CardContent className="p-5 space-y-4">
            <h3 className="text-[10px] font-black text-slate-700 tracking-widest uppercase flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary" /> Pesquisa de Contas Administrativas
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Search text input */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-[#171717]/60 uppercase tracking-widest ml-1 block">Favorecido / Detalhe</label>
                <Input
                  id="input-pagar-search-term"
                  type="text"
                  placeholder="Nome do Fornecedor ou nota..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-[38px] bg-white border border-slate-200 text-[11px] font-medium text-slate-800 transition-colors focus-visible:ring-1 focus-visible:ring-slate-300 rounded-lg placeholder:text-[9.5px] placeholder:text-slate-400"
                />
              </div>

              {/* Status Selector */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-[#171717]/60 uppercase tracking-widest ml-1 block">Filtrar por Status</label>
                <select
                  id="select-pagar-status-filter"
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="h-[38px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 focus:outline-none focus:ring-1 focus:ring-slate-300 font-medium text-slate-800 transition-colors"
                >
                  <option value="TODOS">TODAS AS CONTAS</option>
                  <option value="Pendente">PENDENTES</option>
                  <option value="Pago">PAGAS</option>
                  <option value="Atrasado">ATRASADAS</option>
                </select>
              </div>

              {/* Category Selector */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-[#171717]/60 uppercase tracking-widest ml-1 block">Filtrar por Categoria</label>
                <select
                  id="select-pagar-category-filter"
                  value={selectedCategoryFilter}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="h-[38px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 focus:outline-none focus:ring-1 focus:ring-slate-300 font-medium text-slate-800 transition-colors"
                >
                  <option value="TODOS">TODAS AS CATEGORIAS</option>
                  {Array.from(new Set([...categories, ...bills.map(b => b.categoria).filter(Boolean)])).map(c => (
                    <option key={c} value={c}>{c.toUpperCase()}</option>
                  ))}
                </select>
              </div>

              {/* Date selection start */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-[#171717]/60 uppercase tracking-widest ml-1 block">Data Inicial</label>
                <input
                  id="input-pagar-date-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-[38px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 transition-colors focus:outline-none focus:ring-1 focus:ring-slate-300"
                />
              </div>

              {/* Date selection end */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-[#171717]/60 uppercase tracking-widest ml-1 block">Data Final</label>
                <input
                  id="input-pagar-date-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-[38px] w-full text-[11px] border border-slate-200 rounded-lg bg-white px-3 font-medium text-slate-800 transition-colors focus:outline-none focus:ring-1 focus:ring-slate-300"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-black text-slate-500 uppercase tracking-widest">
                Sincronizado com o Banco de Dados (Supabase)
              </span>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button
                  id="btn-pagar-clear-filters"
                  variant="outline"
                  onClick={handleClearFilters}
                  className="w-full sm:w-auto h-[38px] px-4 text-[9.5px] font-bold uppercase tracking-widest hover:bg-slate-50 text-slate-600 border-slate-200 bg-white shadow-sm rounded-lg cursor-pointer flex items-center justify-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5 mr-1" />
                  Limpar
                </Button>
                <Button
                  id="btn-pagar-export-excel"
                  onClick={exportToExcel}
                  className="w-full sm:w-auto h-[38px] px-5 bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-sm rounded-lg cursor-pointer transition-all hover:scale-[1.02] border-none"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Exportar CSV/XLSX
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* List of bills tables */}
        <Card id="card-pagar-list-wrapper" className="border border-slate-200 bg-white rounded-2xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-black text-slate-700 tracking-widest uppercase">
                Razão Operacional de Despesas
              </h2>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table id="table-contas-a-pagar" className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-5 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">Fornecedor / Favorecido</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">Categoria</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-right">Valor</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">Vencimento</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-center">Status</th>
                  <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">Comentário</th>
                  <th className="px-5 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-xs font-bold animate-pulse">
                      Processando ledger do navegador...
                    </td>
                  </tr>
                ) : paginatedBills.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-16 text-center text-slate-400 text-xs font-medium">
                      Nenhuma conta lançada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  paginatedBills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-4 text-[11.5px] font-bold text-slate-800 uppercase">
                        {bill.fornecedor}
                      </td>
                      <td className="px-4 py-4 text-[11.5px] font-bold text-slate-600 uppercase">
                        {bill.categoria}
                      </td>
                      <td className="px-4 py-4 text-xs font-black text-slate-800 text-right whitespace-nowrap">
                        R$ {bill.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-4 text-xs font-bold text-slate-500">
                        {format(new Date(bill.data_vencimento), "dd/MM/yyyy")}
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className={cn(
                          "text-[9px] font-black px-2.5 py-1 rounded-full uppercase tracking-widest inline-block border",
                          bill.status === "Pago" && "bg-emerald-50 text-emerald-700 border-emerald-200",
                          bill.status === "Pendente" && "bg-amber-50 text-amber-700 border-amber-200",
                          bill.status === "Atrasado" && "bg-rose-50 text-rose-700 border-rose-200"
                        )}>
                          {bill.status}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500 max-w-[200px] truncate" title={bill.observacoes}>
                        {bill.observacoes || "-"}
                      </td>
                      <td className="px-5 py-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Toggle Status */}
                          <Button
                            id={`btn-toggle-bill-${bill.id}`}
                            variant="ghost"
                            size="icon"
                            onClick={() => handleToggleStatus(bill.id)}
                            className={cn(
                              "w-8 h-8 rounded-lg transition-colors p-1.5 cursor-pointer",
                              bill.status === "Pago" 
                                ? "text-amber-500 bg-amber-50 hover:bg-amber-100 hover:text-amber-700" 
                                : "text-emerald-600 bg-emerald-50 hover:bg-emerald-600 hover:text-white"
                            )}
                            title={bill.status === "Pago" ? "Marcar como pendente" : "Marcar como pago"}
                          >
                            <CheckCircle className="w-4 h-4" />
                          </Button>

                          {/* Delete Entry */}
                          <Button
                            id={`btn-delete-bill-${bill.id}`}
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteBill(bill.id)}
                            className="w-8 h-8 rounded-lg text-rose-500 bg-rose-50 hover:bg-rose-600 hover:text-white transition-all cursor-pointer"
                            title="Remover Despesa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table pagination */}
          {filteredBills.length > itemsPerPage && (
            <div className="p-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Página {currentPage} de {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  id="btn-pagar-page-prev"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  className="h-8 text-[10px] font-bold uppercase hover:bg-slate-50 rounded-lg cursor-pointer border-slate-200 text-slate-600 px-3"
                >
                  Anterior
                </Button>
                <Button
                  id="btn-pagar-page-next"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  className="h-8 text-[10px] font-bold uppercase hover:bg-slate-50 rounded-lg cursor-pointer border-slate-200 text-slate-600 px-3"
                >
                  Avançar
                </Button>
              </div>
            </div>
          )}
        </Card>

      </main>

      {/* Adding Bill Modal popup */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[220] p-4">
          <Card className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-100">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">ADMINISTRATIVO</span>
                <h3 className="text-sm font-black uppercase tracking-wide">Lançar Nova Despesa</h3>
              </div>
              <button 
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false)
                  setIsManagingCategories(false)
                  setEditingCategoryOriginal(null)
                }}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddBill} className="p-6 space-y-4 text-slate-700">
              {/* Fornecedor input */}
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Favorecido / Fornecedor *</label>
                <Input
                  id="modal-pagar-fornecedor"
                  type="text"
                  required
                  placeholder="Nome do favorecido da transferência..."
                  value={fornecedor}
                  onChange={(e) => setFornecedor(e.target.value)}
                  className="h-10 text-xs border-slate-200 rounded-lg font-bold text-slate-800"
                />
              </div>

              {/* Valor and Due date in grid */}
              <div className="grid grid-cols-2 gap-4">
                {/* Valor */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Valor da Fatura (R$) *</label>
                  <Input
                    id="modal-pagar-value"
                    type="text"
                    required
                    placeholder="Ex: 1.500,00"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    className="h-10 text-xs border-slate-200 rounded-lg font-bold text-slate-800"
                  />
                </div>

                {/* Due date */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Vencimento *</label>
                  <input
                    id="modal-pagar-due-date"
                    type="date"
                    required
                    value={dataVencimento}
                    onChange={(e) => setDataVencimento(e.target.value)}
                    className="h-10 w-full text-xs border border-slate-200 rounded-lg px-3 focus:outline-none focus:ring-1 focus:ring-slate-400 font-bold text-slate-800"
                  />
                </div>
              </div>

              {/* Category selector + inline category manager */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    Categoria de Despesa
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsManagingCategories((prev) => !prev)
                      setEditingCategoryOriginal(null)
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer",
                      isManagingCategories
                        ? "bg-[#171717] text-white"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                    )}
                  >
                    <Settings2 className="w-3 h-3" />
                    {isManagingCategories ? "Fechar" : "Gerenciar"}
                  </button>
                </div>

                <select
                  id="modal-pagar-category"
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="h-10 w-full text-xs border border-slate-200 rounded-lg bg-white px-3 focus:outline-none focus:ring-1 focus:ring-primary font-bold text-slate-600"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                {isManagingCategories && (
                  <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="text"
                        placeholder="Nova categoria..."
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            e.stopPropagation()
                            handleAddCategory()
                          }
                        }}
                        className="h-8 text-xs bg-white border-slate-200 rounded-lg font-medium text-slate-800"
                      />
                      <Button
                        type="button"
                        onClick={handleAddCategory}
                        className="h-8 px-3 bg-[#171717] hover:bg-[#171717]/90 text-white text-[10px] font-black uppercase tracking-wider rounded-lg shrink-0 cursor-pointer gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar
                      </Button>
                    </div>

                    <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                      {categories.map((cat) => {
                        const isEditing = editingCategoryOriginal === cat
                        return (
                          <div
                            key={cat}
                            className="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5"
                          >
                            {isEditing ? (
                              <>
                                <input
                                  type="text"
                                  value={editingCategoryValue}
                                  onChange={(e) => setEditingCategoryValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      handleSaveEditCategory()
                                    } else if (e.key === "Escape") {
                                      e.preventDefault()
                                      setEditingCategoryOriginal(null)
                                    }
                                  }}
                                  autoFocus
                                  className="flex-1 min-w-0 h-6 text-xs font-bold text-slate-800 border border-slate-300 rounded px-2 focus:outline-none focus:ring-1 focus:ring-slate-400"
                                />
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={handleSaveEditCategory}
                                    className="p-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                                    title="Salvar alteração"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCategoryOriginal(null)}
                                    className="p-1 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer"
                                    title="Cancelar edição"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <span
                                  onClick={() => setCategoria(cat)}
                                  className={cn(
                                    "flex-1 min-w-0 truncate text-xs font-semibold cursor-pointer",
                                    categoria === cat ? "text-slate-900 font-bold" : "text-slate-600"
                                  )}
                                  title="Clique para selecionar esta categoria"
                                >
                                  {cat}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditCategory(cat)}
                                    className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                                    title="Editar categoria"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(cat)}
                                    disabled={categories.length <= 1}
                                    className="p-1 rounded text-rose-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                    title="Apagar categoria"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Observation note */}
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Observação Adicional</label>
                <textarea
                  id="modal-pagar-textarea-obs"
                  rows={2}
                  placeholder="Instruções adicionais de pagamento, chave pix ou anexos/comentários..."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full text-xs font-medium text-slate-600 p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-400"
                />
              </div>

              {/* Control Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3">
                <Button
                  id="modal-pagar-btn-cancel"
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsAddModalOpen(false)
                    setIsManagingCategories(false)
                    setEditingCategoryOriginal(null)
                  }}
                  className="h-10 text-[10px] font-black uppercase tracking-widest border-slate-200 hover:bg-slate-100 rounded-lg px-4 cursor-pointer"
                >
                  Desistir
                </Button>
                <Button
                  id="modal-pagar-btn-save"
                  type="submit"
                  className="h-10 text-[10px] font-black uppercase tracking-widest bg-[#171717] hover:bg-[#171717]/90 text-white rounded-lg px-5 cursor-pointer"
                >
                  Lançar Despesa
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  )
}
