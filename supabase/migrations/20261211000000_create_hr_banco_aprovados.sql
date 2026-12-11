-- =========================================================================
-- SQL PARA CONFIGURAÇÃO NO SUPABASE - REGISTRO & BANCO DE APROVADOS (RH)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.hr_banco_aprovados (
    id TEXT PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    pronome VARCHAR(50),
    email VARCHAR(255) DEFAULT '',
    telefone VARCHAR(50) NOT NULL,
    localizacao TEXT,
    links TEXT,

    escolaridade VARCHAR(100) DEFAULT 'Graduação Completa',
    instituicao VARCHAR(255),
    conclusao VARCHAR(100),
    cursos_complementares TEXT,
    idiomas TEXT,

    experiencias TEXT,
    tempo_funcao VARCHAR(100),
    setores TEXT,
    atividades_conquistas TEXT,

    hard_skills TEXT,
    soft_skills TEXT,

    pretensao_salarial VARCHAR(100),
    disponibilidade VARCHAR(100) DEFAULT 'Remoto',
    areas_interesse TEXT,
    vagas_afirmativas VARCHAR(50) DEFAULT 'Não',

    processos_anteriores TEXT,
    etapas_alcancadas VARCHAR(100) DEFAULT 'Triagem',
    motivo_desclassificacao TEXT,

    curriculo_url TEXT,
    curriculo_name TEXT,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_banco_aprovados_nome
    ON public.hr_banco_aprovados (nome);

CREATE INDEX IF NOT EXISTS idx_hr_banco_aprovados_disponibilidade
    ON public.hr_banco_aprovados (disponibilidade);

ALTER TABLE public.hr_banco_aprovados ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.hr_banco_aprovados TO authenticated;
GRANT ALL ON TABLE public.hr_banco_aprovados TO service_role;
GRANT ALL ON TABLE public.hr_banco_aprovados TO anon;

DROP POLICY IF EXISTS "Acesso total livre para hr_banco_aprovados" ON public.hr_banco_aprovados;
CREATE POLICY "Acesso total livre para hr_banco_aprovados"
ON public.hr_banco_aprovados FOR ALL USING (true) WITH CHECK (true);
