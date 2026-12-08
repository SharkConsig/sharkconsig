-- =========================================================================
-- MIGRATION: ADICIONAR COLUNA DE ALINHAMENTOS NA TABELA PDI
-- SharkConsig - Persistência dedicada do Histórico de Alinhamentos no PDI
-- =========================================================================

ALTER TABLE public.pdi
    ADD COLUMN IF NOT EXISTS alinhamentos JSONB DEFAULT '[]'::jsonb;
