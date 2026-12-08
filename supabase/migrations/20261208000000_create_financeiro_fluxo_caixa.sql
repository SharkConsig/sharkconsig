-- =========================================================================
-- MIGRATION: TABELAS DO FLUXO DE CAIXA E CONTAS BANCÁRIAS (FINANCEIRO)
-- SharkConsig - Persistência de contas bancárias, saldos informados,
-- movimentações externas não computadas no sistema e vínculos bancários.
-- =========================================================================

-- 1. Contas Bancárias da Empresa
CREATE TABLE IF NOT EXISTS public.financeiro_contas_bancarias (
    id TEXT PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    banco VARCHAR(255) NOT NULL,
    agencia VARCHAR(50),
    conta VARCHAR(50),
    tipo VARCHAR(30) DEFAULT 'CORRENTE' NOT NULL,
    saldo_inicial NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    data_referencia DATE DEFAULT CURRENT_DATE NOT NULL,
    cor VARCHAR(20) DEFAULT '#0F172A' NOT NULL,
    is_default_recebimento BOOLEAN DEFAULT false NOT NULL,
    is_default_pagamento BOOLEAN DEFAULT false NOT NULL,
    ativa BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_contas_bancarias_ativa
    ON public.financeiro_contas_bancarias(ativa);
CREATE INDEX IF NOT EXISTS idx_fin_contas_bancarias_created_at
    ON public.financeiro_contas_bancarias(created_at ASC);

-- 2. Movimentações Manuais, Conciliações de Saldo, Transferências e Valores Externos
CREATE TABLE IF NOT EXISTS public.financeiro_fluxo_movimentacoes (
    id TEXT PRIMARY KEY,
    tipo VARCHAR(30) NOT NULL, -- 'ENTRADA' | 'SAIDA' | 'TRANSFERENCIA' | 'AJUSTE'
    descricao TEXT NOT NULL,
    categoria VARCHAR(120) NOT NULL,
    valor NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    data DATE DEFAULT CURRENT_DATE NOT NULL,
    conta_id TEXT NOT NULL REFERENCES public.financeiro_contas_bancarias(id) ON DELETE CASCADE,
    conta_destino_id TEXT REFERENCES public.financeiro_contas_bancarias(id) ON DELETE SET NULL,
    observacoes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_fluxo_mov_data
    ON public.financeiro_fluxo_movimentacoes(data DESC);
CREATE INDEX IF NOT EXISTS idx_fin_fluxo_mov_conta_id
    ON public.financeiro_fluxo_movimentacoes(conta_id);

-- 3. Vínculos de Lançamentos Integrados (Contas a Receber, Contas a Pagar e PJ -> Conta Bancária)
CREATE TABLE IF NOT EXISTS public.financeiro_fluxo_vinculos (
    uid TEXT PRIMARY KEY,
    conta_id TEXT NOT NULL REFERENCES public.financeiro_contas_bancarias(id) ON DELETE CASCADE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_fluxo_vinculos_conta_id
    ON public.financeiro_fluxo_vinculos(conta_id);

-- Trigger updated_at para financeiro_contas_bancarias
CREATE OR REPLACE FUNCTION public.update_fin_contas_bancarias_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

DROP TRIGGER IF EXISTS trigger_update_fin_contas_bancarias_updated_at ON public.financeiro_contas_bancarias;
CREATE TRIGGER trigger_update_fin_contas_bancarias_updated_at
    BEFORE UPDATE ON public.financeiro_contas_bancarias
    FOR EACH ROW
    EXECUTE FUNCTION public.update_fin_contas_bancarias_updated_at();

-- Row Level Security & Permissões
ALTER TABLE public.financeiro_contas_bancarias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_fluxo_movimentacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_fluxo_vinculos ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.financeiro_contas_bancarias TO authenticated, anon, service_role;
GRANT ALL ON TABLE public.financeiro_fluxo_movimentacoes TO authenticated, anon, service_role;
GRANT ALL ON TABLE public.financeiro_fluxo_vinculos TO authenticated, anon, service_role;

DROP POLICY IF EXISTS "Acesso total financeiro_contas_bancarias" ON public.financeiro_contas_bancarias;
CREATE POLICY "Acesso total financeiro_contas_bancarias"
    ON public.financeiro_contas_bancarias FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total financeiro_fluxo_movimentacoes" ON public.financeiro_fluxo_movimentacoes;
CREATE POLICY "Acesso total financeiro_fluxo_movimentacoes"
    ON public.financeiro_fluxo_movimentacoes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total financeiro_fluxo_vinculos" ON public.financeiro_fluxo_vinculos;
CREATE POLICY "Acesso total financeiro_fluxo_vinculos"
    ON public.financeiro_fluxo_vinculos FOR ALL USING (true) WITH CHECK (true);
