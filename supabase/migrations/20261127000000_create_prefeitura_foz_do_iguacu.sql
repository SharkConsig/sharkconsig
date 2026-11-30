-- Migration: Criação e Normalização das tabelas da PREFEITURA DE FOZ DO IGUAÇU
-- Modelo Foz do Iguaçu: cpf, nome, matricula, margem_total, margem_disponivel, margem_total_cartao, margem_disponivel_cartao, origem, vinculo, telefone_1, telefone_2, telefone_3

DROP TABLE IF EXISTS public.base_consulta_prefeitura_foz_do_iguacu CASCADE;
DROP TABLE IF EXISTS public.prefeitura_foz_do_iguacu_matriculas CASCADE;
DROP TABLE IF EXISTS public.prefeitura_foz_do_iguacu_clientes CASCADE;

-- 1. Tabela de Clientes (Dados Pessoais)
CREATE TABLE IF NOT EXISTS public.prefeitura_foz_do_iguacu_clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cpf TEXT UNIQUE NOT NULL,
    nome TEXT,
    telefone_1 TEXT,
    telefone_2 TEXT,
    telefone_3 TEXT,
    ultima_atualizacao_lote_em TIMESTAMPTZ,
    ultima_atualizacao_lote_tipo TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Tabela de Matrículas (Origem, Vínculo e Margens)
CREATE TABLE IF NOT EXISTS public.prefeitura_foz_do_iguacu_matriculas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id UUID REFERENCES public.prefeitura_foz_do_iguacu_clientes(id) ON DELETE CASCADE,
    matricula TEXT NOT NULL,
    origem TEXT,
    vinculo TEXT,
    margem_total NUMERIC(15, 2) DEFAULT 0.00,
    margem_disponivel NUMERIC(15, 2) DEFAULT 0.00,
    margem_total_cartao NUMERIC(15, 2) DEFAULT 0.00,
    margem_disponivel_cartao NUMERIC(15, 2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(cliente_id, matricula)
);

-- 3. Tabela de Busca Rápida / Materialização Prefeitura de Foz do Iguaçu
CREATE TABLE IF NOT EXISTS public.base_consulta_prefeitura_foz_do_iguacu (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cpf TEXT,
    nome TEXT,
    matricula TEXT,
    origem TEXT,
    vinculo TEXT,
    margem_total NUMERIC(15, 2),
    margem_disponivel NUMERIC(15, 2),
    margem_total_cartao NUMERIC(15, 2),
    margem_disponivel_cartao NUMERIC(15, 2),
    telefone_1 TEXT,
    telefone_2 TEXT,
    telefone_3 TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Índices de Otimização de Performance
CREATE INDEX IF NOT EXISTS idx_pref_foz_do_iguacu_cli_cpf ON public.prefeitura_foz_do_iguacu_clientes(cpf);
CREATE INDEX IF NOT EXISTS idx_pref_foz_do_iguacu_mat_cli ON public.prefeitura_foz_do_iguacu_matriculas(cliente_id);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_cpf ON public.base_consulta_prefeitura_foz_do_iguacu(cpf);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_origem ON public.base_consulta_prefeitura_foz_do_iguacu(origem);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_vinculo ON public.base_consulta_prefeitura_foz_do_iguacu(vinculo);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_margem_disp ON public.base_consulta_prefeitura_foz_do_iguacu(margem_disponivel);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_margem_cartao ON public.base_consulta_prefeitura_foz_do_iguacu(margem_disponivel_cartao);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_tel1 ON public.base_consulta_prefeitura_foz_do_iguacu(telefone_1);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_tel2 ON public.base_consulta_prefeitura_foz_do_iguacu(telefone_2);
CREATE INDEX IF NOT EXISTS idx_base_pref_foz_do_iguacu_tel3 ON public.base_consulta_prefeitura_foz_do_iguacu(telefone_3);

-- Ativar Row Level Security (RLS)
ALTER TABLE public.prefeitura_foz_do_iguacu_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prefeitura_foz_do_iguacu_matriculas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.base_consulta_prefeitura_foz_do_iguacu ENABLE ROW LEVEL SECURITY;

-- Políticas de Acesso
DROP POLICY IF EXISTS "Acesso total clientes_pref_foz_do_iguacu" ON public.prefeitura_foz_do_iguacu_clientes;
CREATE POLICY "Acesso total clientes_pref_foz_do_iguacu" ON public.prefeitura_foz_do_iguacu_clientes FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total matriculas_pref_foz_do_iguacu" ON public.prefeitura_foz_do_iguacu_matriculas;
CREATE POLICY "Acesso total matriculas_pref_foz_do_iguacu" ON public.prefeitura_foz_do_iguacu_matriculas FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acesso total base_consulta_prefeitura_foz_do_iguacu" ON public.base_consulta_prefeitura_foz_do_iguacu;
CREATE POLICY "Acesso total base_consulta_prefeitura_foz_do_iguacu" ON public.base_consulta_prefeitura_foz_do_iguacu FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Conceder permissões
GRANT ALL ON public.prefeitura_foz_do_iguacu_clientes TO authenticated, anon, service_role;
GRANT ALL ON public.prefeitura_foz_do_iguacu_matriculas TO authenticated, anon, service_role;
GRANT ALL ON public.base_consulta_prefeitura_foz_do_iguacu TO authenticated, anon, service_role;

-- Função de sincronização
CREATE OR REPLACE FUNCTION public.refresh_base_consulta_prefeitura_foz_do_iguacu()
RETURNS text AS $$
DECLARE
    start_time timestamptz := now();
    inserted_rows int;
BEGIN
    PERFORM set_config('work_mem', '256MB', true);
    PERFORM set_config('maintenance_work_mem', '1GB', true);
    PERFORM set_config('statement_timeout', '1800000', true);

    TRUNCATE TABLE public.base_consulta_prefeitura_foz_do_iguacu;

    INSERT INTO public.base_consulta_prefeitura_foz_do_iguacu (
        cpf, nome, matricula, origem, vinculo,
        margem_total, margem_disponivel, margem_total_cartao, margem_disponivel_cartao,
        telefone_1, telefone_2, telefone_3
    )
    SELECT
        c.cpf, c.nome, m.matricula, m.origem, m.vinculo,
        m.margem_total, m.margem_disponivel, m.margem_total_cartao, m.margem_disponivel_cartao,
        c.telefone_1, c.telefone_2, c.telefone_3
    FROM public.prefeitura_foz_do_iguacu_clientes c
    INNER JOIN public.prefeitura_foz_do_iguacu_matriculas m ON c.id = m.cliente_id;

    GET DIAGNOSTICS inserted_rows = ROW_COUNT;
    RETURN 'SUCCESS. Rows inserted into PREFEITURA DE FOZ DO IGUAÇU: ' || inserted_rows || ' (' || (now() - start_time) || ')';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.refresh_base_consulta_prefeitura_foz_do_iguacu() TO authenticated, service_role, anon;

-- Registrar convênio na tabela de convênios para Chamados e Propostas
INSERT INTO public.convenios (nome) VALUES ('PREFEITURA FOZ DO IGUAÇU') ON CONFLICT (nome) DO NOTHING;
