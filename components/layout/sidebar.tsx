"use client"

import { useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname, useSearchParams } from "next/navigation"
import { cn } from "@/lib/utils"
import { 
  FileUp, 
  PlusCircle, 
  Users, 
  Search,
  MessageSquarePlus,
  MessageSquareText,
  ClipboardList,
  FileEdit,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Settings,
  Rocket,
  Landmark,
  Calendar,
  Briefcase,
  Clock,
  History,
  AlertTriangle,
  GraduationCap,
  Calculator,
  Table,
  UserCheck,
  Kanban,
  Target,
  Globe,
  Megaphone,
  UserPlus,
  Wallet,
  Award
} from "lucide-react"
import { useSidebar } from "@/context/sidebar-context"

import { useAuth } from "@/context/auth-context"

const allMenuItems = [
  {
    title: "",
    items: [
      { 
        name: "ACERTO FÁCIL", 
        href: "/acerto-facil", 
        icon: Globe, 
        roles: ["Administrador", "Desenvolvedor", "Supervisor", "Operacional", "Corretor", "Monitoramento", "Estágio", "Processo Seletivo", "PROCESSO SELETIVO", "Recursos Humanos", "RH"] 
      },
      { 
        name: "PERFIL PROFISSIONAL", 
        href: "/perfil-profissional", 
        icon: UserCheck, 
        roles: ["Administrador", "Desenvolvedor", "Supervisor", "Operacional", "Corretor", "Monitoramento", "Estágio", "Processo Seletivo", "PROCESSO SELETIVO", "Recursos Humanos", "RH"] 
      },
      { 
        name: "COMECE AQUI", 
        href: "/start-comercial-dev", 
        icon: Rocket, 
        isSpecialStart: true,
        roles: ["Administrador", "Supervisor", "Operacional", "Corretor", "Monitoramento", "Estágio", "Desenvolvedor", "RH"] 
      },
      { 
        name: "TREINAMENTO", 
        href: "/treinamento", 
        icon: GraduationCap, 
        roles: ["Administrador", "Desenvolvedor", "Supervisor", "Operacional", "Corretor", "Monitoramento", "Estágio", "Processo Seletivo", "PROCESSO SELETIVO", "Recursos Humanos", "RH"] 
      },
      { 
        name: "KANBAN", 
        href: "/kanban", 
        icon: Kanban, 
        roles: ["Administrador", "Desenvolvedor", "Supervisor", "Operacional", "Corretor", "Monitoramento", "Estágio", "Estagio", "Processo Seletivo", "PROCESSO SELETIVO", "Recursos Humanos", "RH"] 
      },
      { 
        name: "DASHBOARD", 
        href: "/", 
        icon: Landmark, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio", "Recursos Humanos"] 
      },
      { 
        name: "ACESSAR CLIENTE", 
        href: "/pesquisa", 
        icon: Search, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio"] 
      },
      { 
        name: "CALCULADORA", 
        href: "/calculadora", 
        icon: Calculator, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio", "Monitoramento"] 
      },
      { 
        name: "IMPORTAR LOTE", 
        href: "/importar", 
        icon: FileUp, 
        roles: ["Administrador", "Desenvolvedor"] 
      }
    ]
  },
  {
    title: "CAMPANHA",
    items: [
      { 
        name: "CRIAR CAMPANHA", 
        href: "/campanhas/nova", 
        icon: PlusCircle, 
        roles: ["Administrador", "Desenvolvedor", "Operacional"] 
      },
      { 
        name: "CAMPANHAS", 
        href: "/campanhas", 
        icon: Users, 
        roles: ["Administrador", "Desenvolvedor", "Operacional"] 
      },
      { 
        name: "ACESSAR CAMPANHA", 
        href: "/campanhas/distribuicao", 
        icon: Users, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio"] 
      }
    ]
  },
  {
    title: "CÉLULAS DE VENDAS",
    items: [
      { 
        name: "CÉLULAS DE VENDAS", 
        href: "/celulas-vendas", 
        icon: Users, 
        roles: ["Administrador", "Desenvolvedor"] 
      }
    ]
  },
  {
    title: "CHAMADOS",
    items: [
      { 
        name: "ABRIR CHAMADO", 
        href: "/chamados/novo", 
        icon: MessageSquarePlus, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio"] 
      },
      { 
        name: "CHAMADOS", 
        href: "/chamados", 
        icon: MessageSquareText, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional", "Estágio"] 
      }
    ]
  },
  {
    title: "PROPOSTAS",
    items: [
      { 
        name: "TABELAS DE COEFICIENTES", 
        href: "/propostas/tabelas", 
        icon: Table, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional"] 
      },
      { 
        name: "DIGITAR PROPOSTA", 
        href: "/propostas/nova", 
        icon: FileEdit, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional"] 
      },
      { 
        name: "PROPOSTAS", 
        href: "/propostas", 
        icon: ClipboardList, 
        roles: ["Administrador", "Desenvolvedor", "Corretor", "Supervisor", "Operacional"] 
      }
    ]
  },
  {
    title: "RECURSOS HUMANOS",
    items: [
      { 
        name: "PDI", 
        href: "/pdi", 
        icon: Target, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor", "Operacional", "Supervisor"] 
      },
      { 
        name: "ENTREVISTAS", 
        href: "/entrevistas", 
        icon: Calendar, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "BANCO DE APROVADOS", 
        href: "/banco-aprovados", 
        icon: Award, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "CANDIDATOS SITE", 
        href: "/candidatos", 
        icon: Users, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "PERFIL CANDIDATOS", 
        href: "/perfil-candidatos", 
        icon: UserCheck, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "COLABORADORES", 
        href: "/colaboradores", 
        icon: Briefcase, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "BANCO DE TALENTOS", 
        href: "/banco-talentos", 
        icon: ClipboardList, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "GESTÃO DE USUÁRIOS", 
        href: "/configuracoes/usuarios", 
        icon: Users, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "ADVERTÊNCIA", 
        href: "/advertencias", 
        icon: AlertTriangle, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "TEMPO DE EMPRESA", 
        href: "/tempo-empresa", 
        icon: Clock, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      },
      { 
        name: "CAPACITAÇÃO PJ", 
        href: "/capacitacao-pj", 
        icon: GraduationCap, 
        roles: ["Recursos Humanos", "Administrador", "Desenvolvedor"] 
      }
    ]
  },
  {
    title: "MARKETING",
    items: [
      { 
        name: "MARKETING", 
        href: "/marketing", 
        icon: Megaphone, 
        roles: ["Administrador", "Desenvolvedor", "Recursos Humanos"] 
      }
    ]
  },
  {
    title: "FINANCEIRO",
    items: [
      { 
        name: "FLUXO DE CAIXA", 
        href: "/financeiro/fluxo-de-caixa", 
        icon: Wallet, 
        roles: ["Administrador", "Desenvolvedor"] 
      },
      { 
        name: "CONTAS A PAGAR", 
        href: "/financeiro/contas-a-pagar", 
        icon: Landmark, 
        roles: ["Administrador", "Desenvolvedor"] 
      },
      { 
        name: "CONTAS A RECEBER", 
        href: "/financeiro/contas-a-receber", 
        icon: ClipboardList, 
        roles: ["Administrador", "Desenvolvedor"] 
      },
      { 
        name: "HISTÓRICO PAGAMENTOS PJ", 
        href: "/financeiro/historico-pagamentos-pj", 
        icon: History, 
        roles: ["Administrador", "Desenvolvedor"] 
      },
      { 
        name: "CONFIGURAÇÕES FINANCEIRAS", 
        href: "/financeiro/configuracoes", 
        icon: Settings, 
        roles: ["Administrador", "Desenvolvedor"] 
      }
    ]
  },
  {
    title: "",
    items: [
      { 
        name: "CONFIGURAÇÕES", 
        href: "/configuracoes", 
        icon: Settings, 
        roles: ["Administrador", "Desenvolvedor", "Recursos Humanos"] 
      }
    ]
  }
]

interface SidebarProps {
  isOpen?: boolean
  onClose?: () => void
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const originParam = searchParams.get("origem")
  const isComeceAquiActive = pathname === "/capacitacao-pj" && originParam === "comece-aqui"
  const { isCollapsed, toggleCollapse, isHovered: contextHovered, setIsHovered: contextSetHovered, isTrainingBlocked } = useSidebar()
  const { perfil, user, isAdmin, isRecursosHumanos, isCorretor, isDeveloper } = useAuth()
  const isHovered = contextHovered ?? false
  const setIsHovered = contextSetHovered ?? (() => {})
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({})

  const isCampanhaAtendimento = pathname?.startsWith("/campanhas/atendimento/")
  const effectiveCollapsed = isCollapsed && !isHovered

  // Isenção do bloqueio durante aula em andamento
  const userRole = (perfil?.role || "").trim()
  const regimeUpperCheck = (perfil?.regime_contratacao || user?.user_metadata?.regime_contratacao || "").toUpperCase().trim()
  const isPJCheck = regimeUpperCheck.includes("PJ")
  const isIsentoBloqueioGeral = Boolean(
    isDeveloper ||
    userRole === "Desenvolvedor" ||
    userRole === "Administrador" ||
    isAdmin ||
    userRole === "Supervisor" ||
    userRole === "Operacional" ||
    isPJCheck
  )
  const isBlockedByTraining = Boolean(isTrainingBlocked && !isIsentoBloqueioGeral)

  const isCollapsibleStyle = perfil?.role === 'Administrador' || perfil?.role === 'Desenvolvedor' || isAdmin

  const toggleSection = (title: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [title]: !prev[title]
    }))
  }

  const regimeUpper = (perfil?.regime_contratacao || user?.user_metadata?.regime_contratacao || '').toUpperCase().trim()
  const isDevUser = Boolean(isDeveloper || perfil?.role === 'Desenvolvedor')
  const isCorretorPJ = !isDevUser && !isAdmin && perfil?.role === 'Corretor' && regimeUpper === 'PJ'

  const processedMenuItems = allMenuItems.map(section => {
    let items = section.items;

    if (section.title === "PROPOSTAS") {
      // Oculta o grupo PROPOSTAS para o acesso de Recursos Humanos
      if (isRecursosHumanos && !isAdmin) {
        return {
          title: "",
          items: []
        }
      }

      items = items.map(item => {
        if (item.href === "/propostas/tabelas") {
          return {
            ...item,
            name: "TABELAS DE COEFICIENTES"
          }
        }
        return item
      })
    }

    if (isCorretorPJ && section.title === "RECURSOS HUMANOS") {
      return {
        title: "",
        items: [
          ...items
            .filter(item => item.href === "/capacitacao-pj")
            .map(item => ({ ...item, name: "CAPACITAÇÃO" })),
          {
            name: "HISTÓRICO DE PAGAMENTOS",
            href: "/financeiro/historico-pagamentos-pj",
            icon: History,
            roles: ["Corretor", "Administrador", "Desenvolvedor"]
          }
        ]
      }
    }
    return { ...section, items }
  })

  const isCLTUser = regimeUpper.includes("CLT")

  const filteredMenuItems = processedMenuItems
    .map(section => ({
      ...section,
      items: section.items.filter(item => {
        // ACESSAR CLIENTE visível para todos os usuários do sistema
        if (item.name === "ACESSAR CLIENTE" || item.href === "/pesquisa") {
          return true
        }

        // ABRIR CHAMADO: visível para PJ e liberado no regime CLT exclusivamente para o usuário 'Monitoramento' (e Admins/Devs)
        if (item.name === "ABRIR CHAMADO" || item.href === "/chamados/novo") {
          const isUserMonitoramento = 
            (perfil?.role || "").toLowerCase().includes("monitor") || 
            Boolean((perfil as any)?.funcao && String((perfil as any)?.funcao).toLowerCase().includes("monitor"))
          if (isCLTUser && !isUserMonitoramento && !isAdmin && !isDevUser) {
            return false
          }
          return true
        }

        // ACERTO FÁCIL, IGNORE/INGNORE e MARKETING: visíveis apenas em ambiente de desenvolvimento (ocultos em produção)
        if (
          item.name === "ACERTO FÁCIL" || 
          item.href === "/acerto-facil" ||
          item.name === "CANDIDATOS SITE" || 
          item.name === "INGNORE" || 
          item.name === "IGNORE" || 
          item.href === "/candidatos" ||
          item.name === "MARKETING" || 
          item.href === "/marketing"
        ) {
          if (process.env.NODE_ENV === "production") {
            return false
          }
          if (item.name === "ACERTO FÁCIL" || item.href === "/acerto-facil") {
            return true
          }
        }

        // Se for o link COMECE AQUI, visível para todos os usuários do sistema
        if (item.name === "COMECE AQUI" || item.href === "/start-comercial-dev") {
          return true
        }

        // PERFIL PROFISSIONAL visível para todos os colaboradores do sistema
        if (item.href === "/perfil-profissional") {
          return true
        }

        // KANBAN: visível para todos os usuários autorizados, EXCETO Corretor PJ (com liberação exclusiva para Thiago Mello Couto)
        if (item.href === "/kanban") {
          const uNomeNorm = (perfil?.nome || user?.email || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
          const isThiago = uNomeNorm.includes("thiago mello") || uNomeNorm.includes("thiago couto") || (uNomeNorm.includes("thiago") && uNomeNorm.includes("mello"))
          if (isCorretorPJ && !isThiago) return false
          return true
        }

        // Se for o link de capacitação e for Corretor PJ, permite!
        if (item.href === "/capacitacao-pj" && isCorretorPJ) return true
        if (item.href === "/propostas/tabelas") return true

        // Se for admin via email (superadmin), vê tudo
        if (isAdmin) return true
        
        // Se tiver o perfil carregado, verifica a role
        if (perfil?.role) {
          const effectiveRole = 
            (perfil.role === 'Processo Seletivo' || perfil.role === 'PROCESSO SELETIVO') ? 'Corretor' : 
            (perfil.role === 'Monitoramento' || perfil.role === 'MONITORAMENTO') ? 'Operacional' : 
            perfil.role
          if (item.roles.includes(effectiveRole)) {
            return true
          }
        }

        if ((isRecursosHumanos || perfil?.role === 'Recursos Humanos') && item.roles.includes('Recursos Humanos')) {
          return true
        }
        
        return false
      })
    }))
    .filter(section => section.items.length > 0)

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[140] lg:hidden"
          onClick={onClose}
        />
      )}

      <aside 
        onMouseEnter={() => isCollapsed && setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={cn(
          "bg-sidebar border-r border-slate-200 flex flex-col h-screen transition-all duration-300 z-[150] sidebar-shadow",
          "fixed inset-y-0 left-0 lg:sticky lg:top-0 lg:translate-x-0",
          effectiveCollapsed ? "w-20" : "w-64",
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          isCampanhaAtendimento && "pointer-events-none opacity-40 cursor-not-allowed select-none"
        )}
      >
        <div className={cn(
          "p-6 flex items-center",
          effectiveCollapsed ? "justify-center" : "justify-between"
        )}>
          <Link 
            href="/" 
            className={cn("flex items-center justify-start", isBlockedByTraining && "pointer-events-none opacity-40")}
          >
            <div className={cn(
              "relative transition-all duration-300",
              effectiveCollapsed ? "w-10 h-10" : "w-[160px] h-10"
            )}>
              <Image 
                src={effectiveCollapsed ? "/favicon.jpg" : "/logo.png"} 
                alt="SharkConsig Logo" 
                fill 
                className={cn(
                  "object-contain",
                  effectiveCollapsed ? "object-center rounded-lg" : "object-left"
                )}
                referrerPolicy="no-referrer"
              />
            </div>
          </Link>
          {!effectiveCollapsed && (
            <button 
              onClick={toggleCollapse}
              className="hidden lg:flex w-8 h-8 items-center justify-center bg-slate-50 rounded-lg text-slate-400 hover:text-primary transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
        </div>

        {effectiveCollapsed && (
          <div className="hidden lg:flex justify-center mb-4">
            <button 
              onClick={toggleCollapse}
              className="w-8 h-8 flex items-center justify-center bg-slate-50 rounded-lg text-slate-400 hover:text-primary transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}

        <nav className="flex-1 px-4 py-4 overflow-y-auto no-scrollbar">
          {filteredMenuItems.map((section, idx) => {
            const isCollapsed = !effectiveCollapsed && isCollapsibleStyle && section.title ? !expandedSections[section.title] : false
            return (
              <div key={section.title || `flat-${idx}`} className="mb-6">
                {!effectiveCollapsed && section.title && (
                  <div
                    onClick={() => isCollapsibleStyle && toggleSection(section.title)}
                    className={cn(
                      "flex items-center justify-between px-4 mb-3",
                      isCollapsibleStyle && "cursor-pointer select-none group"
                    )}
                  >
                    <h2 className={cn(
                      "text-[10px] font-bold text-slate-400 tracking-widest uppercase transition-colors",
                      isCollapsibleStyle && "group-hover:text-slate-600"
                    )}>
                      {section.title}
                    </h2>
                    {isCollapsibleStyle && (
                      <ChevronDown
                        className={cn(
                          "w-3.5 h-3.5 text-slate-400 transition-transform duration-200",
                          isCollapsed ? "-rotate-90 text-slate-400" : "rotate-0 text-slate-500"
                        )}
                      />
                    )}
                  </div>
                )}
                <div 
                  className={cn(
                    "space-y-1 overflow-hidden transition-all duration-300",
                    isCollapsed ? "max-h-0 opacity-0 pointer-events-none" : "max-h-[1000px] opacity-100"
                  )}
                >
                  {section.items.map((item) => {
                    const isComeceAqui = item.name === "COMECE AQUI" || item.href === "/start-comercial-dev"
                    const isActive = pathname === item.href
                    const isItemBlocked = isBlockedByTraining && item.href !== "/treinamento"

                    return (
                      <Link
                        key={item.name}
                        href={item.href}
                        onClick={(e) => {
                          if (isItemBlocked) {
                            e.preventDefault()
                            return
                          }
                          onClose()
                        }}
                        title={effectiveCollapsed ? item.name : ""}
                        className={cn(
                          "flex items-center gap-3 rounded-lg text-[11px] font-semibold transition-all",
                          effectiveCollapsed ? "justify-center p-3" : "px-4 py-3",
                          isItemBlocked
                            ? "pointer-events-none opacity-30 cursor-not-allowed select-none"
                            : isComeceAqui
                            ? "bg-[#19223D] text-white hover:bg-[#222e54] shadow-sm mb-2 font-bold"
                            : isActive 
                            ? "bg-primary text-white shadow-lg shadow-slate-200" 
                            : "text-slate-500 hover:bg-slate-50 hover:text-primary",
                          item.name === "CONFIGURAÇÕES" && !effectiveCollapsed && "mt-6"
                        )}
                      >
                        <item.icon 
                          className={cn(
                            "w-[18px] h-[18px] flex-shrink-0", 
                            isComeceAqui 
                              ? "text-[#009966]" 
                              : isActive 
                              ? "text-white" 
                              : "text-primary"
                          )} 
                        />
                        {!effectiveCollapsed && <span>{item.name}</span>}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        {!effectiveCollapsed && (
          <div className="px-4 pb-4 pt-1 mt-auto shrink-0">
            <div className="relative flex flex-col items-center">
              <img
                src="/images/christmas-sidebar-reindeer.jpg"
                alt="Mascote natalino SharkConsig"
                referrerPolicy="no-referrer"
                className="w-28 h-28 object-contain mix-blend-multiply -mb-3 relative z-10 pointer-events-none select-none"
              />
              <div className="w-full bg-gradient-to-b from-emerald-50/75 to-slate-50 border border-emerald-100/80 rounded-xl px-4 py-3 text-center">
                <p className="text-[10px] font-extrabold text-emerald-700 tracking-wider uppercase">
                  Boas Festas
                </p>
                <p className="text-[11px] font-bold text-slate-600 mt-0.5">
                  SharkConsig • v2.4.0-pro
                </p>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  )
}
