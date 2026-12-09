-- =========================================================================
-- MIGRATION: TABELAS DE CONTAS A PAGAR E CATEGORIAS (FINANCEIRO)
-- SharkConsig - Persistência no Supabase de despesas administrativas e
-- categorias personalizadas gerenciadas pelo usuário.
-- =========================================================================

-- 1. Categorias de Despesas (Contas a Pagar)
CREATE TABLE IF NOT EXISTS public.financeiro_contas_a_pagar_categorias (
    id TEXT PRIMARY KEY,
    nome VARCHAR(150) NOT NULL UNIQUE,
    ordem INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_contas_pagar_cat_ordem
    ON public.financeiro_contas_a_pagar_categorias(ordem ASC, created_at ASC);

-- 2. Lançamentos de Contas a Pagar
CREATE TABLE IF NOT EXISTS public.financeiro_contas_a_pagar (
    id TEXT PRIMARY KEY,
    fornecedor TEXT NOT NULL,
    valor NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    data_vencimento DATE NOT NULL,
    categoria VARCHAR(150) NOT NULL,
    status VARCHAR(30) DEFAULT 'Pendente' NOT NULL,
    observacoes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_contas_pagar_vencimento
    ON public.financeiro_contas_a_pagar(data_vencimento DESC);
CREATE INDEX IF NOT EXISTS idx_fin_contas_pagar_status
    ON public.financeiro_contas_a_pagar(status);

-- Trigger updated_at para financeiro_contas_a_pagar
CREATE OR REPLACE FUNCTION public.update_fin_contas_a_pagar_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

DROP TRIGGER IF EXISTS trigger_update_fin_contas_a_pagar_updated_at ON public.financeiro_contas_a_pagar;
CREATE TRIGGER trigger_update_fin_contas_a_pagar_updated_at
    BEFORE UPDATE ON public.financeiro_contas_a_pagar
    FOR EACH ROW
    EXECUTE FUNCTION public.update_fin_contas_a_pagar_updated_at();

-- Row Level Security & Permissões
ALTER TABLE public.financeiro_contas_a_pagar_categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_contas_a_pagar ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.financeiro_contas_a_pagar_categorias TO authenticated, anon, service_role;
GRANT ALL ON TABLE public.financeiro_contas_a_pagar TO authenticated, anon, service_role;

DROP POLICY IF EXISTS "Acesso total financeiro_contas_a_pagar_categorias" ON public.financeiro_contas_a_pagar_categorias;
CREATE POLICY "Acesso total financeiro_contas_a_pagar_categorias"
    ON public.financeiro_contas_a_pagar_categorias FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total financeiro_contas_a_pagar" ON public.financeiro_contas_a_pagar;
CREATE POLICY "Acesso total financeiro_contas_a_pagar"
    ON public.financeiro_contas_a_pagar FOR ALL USING (true) WITH CHECK (true);

-- Categorias padrão iniciais
INSERT INTO public.financeiro_contas_a_pagar_categorias (id, nome, ordem)
VALUES
    ('cat-default-1', 'Sistemas / Softwares', 1),
    ('cat-default-2', 'Aluguel / Infraestrutura', 2),
    ('cat-default-3', 'Comissões / Repasses', 3),
    ('cat-default-4', 'Salários / Pró-Labore', 4),
    ('cat-default-5', 'Marketing / Tráfego', 5),
    ('cat-default-6', 'Impostos / Contador', 6),
    ('cat-default-7', 'Outros', 7)
ON CONFLICT (nome) DO NOTHING;
