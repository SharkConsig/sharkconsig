-- ==============================================================================
-- SharkConsig: RPCs SQL de Totalizadores do Dashboard + Índices Compostos
-- Reduz tráfego de rede, cache/buffers e uso de RAM no Supabase e no navegador.
-- ==============================================================================

-- 1. RPC: Soma anual de produção paga (substitui download completo de propostas do ano)
CREATE OR REPLACE FUNCTION public.get_dashboard_annual_produced(
  p_target_year integer,
  p_paid_statuses text[]
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_sum numeric := 0;
  v_base_past numeric := 0;
  v_start_of_year timestamptz;
BEGIN
  v_start_of_year := make_timestamptz(p_target_year, 1, 1, 0, 0, 0, 'America/Sao_Paulo');

  IF p_target_year = 2026 THEN
    v_base_past := 1463607.97;
  END IF;

  SELECT COALESCE(SUM(
    CASE
      WHEN p.valor_producao IS NULL THEN 0
      ELSE p.valor_producao::numeric
    END
  ), 0)
  INTO v_sum
  FROM public.propostas p
  CROSS JOIN LATERAL (
    SELECT
      CASE
        WHEN NULLIF(TRIM(COALESCE(p.data_pago_cliente::text, '')), '') IS NOT NULL
             AND TRIM(p.data_pago_cliente::text) ~ '^\d{4}-\d{2}-\d{2}'
          THEN SUBSTRING(TRIM(p.data_pago_cliente::text) FROM 1 FOR 10)::date
        WHEN NULLIF(TRIM(COALESCE(p.data_pago_cliente::text, '')), '') IS NOT NULL
             AND TRIM(p.data_pago_cliente::text) ~ '^\d{2}/\d{2}/\d{4}'
          THEN to_date(SUBSTRING(TRIM(p.data_pago_cliente::text) FROM 1 FOR 10), 'DD/MM/YYYY')
        ELSE (p.updated_at AT TIME ZONE 'America/Sao_Paulo')::date
      END AS effective_date
  ) d
  WHERE p.status = ANY(p_paid_statuses)
    AND (
      p.updated_at >= v_start_of_year
      OR (p.data_pago_cliente IS NOT NULL AND TRIM(p.data_pago_cliente::text) <> '')
    )
    AND EXTRACT(YEAR FROM d.effective_date)::integer = p_target_year
    AND (p_target_year <> 2026 OR d.effective_date >= DATE '2026-04-01');

  RETURN v_base_past + COALESCE(v_sum, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_dashboard_annual_produced(integer, text[]) TO authenticated, service_role;

-- 2. RPC: Contagem de chamados aprovados agrupados por usuário no período
CREATE OR REPLACE FUNCTION public.get_dashboard_approved_tickets_by_user(
  p_start_ts timestamptz,
  p_end_ts timestamptz,
  p_approved_statuses text[]
)
RETURNS TABLE(user_id uuid, approved_count bigint)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT
    c.user_id,
    COUNT(*)::bigint AS approved_count
  FROM public.chamados c
  WHERE c.user_id IS NOT NULL
    AND c.created_at >= p_start_ts
    AND c.created_at <= p_end_ts
    AND TRANSLATE(
      UPPER(TRIM(COALESCE(c.status, 'ABERTO'))),
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
      'AAAAAEEEEIIIIOOOOOUUUUC'
    ) = ANY(p_approved_statuses)
  GROUP BY c.user_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_dashboard_approved_tickets_by_user(timestamptz, timestamptz, text[]) TO authenticated, service_role;

-- 3. Índices compostos para evitar ordenações pesadas em memória (work_mem)
CREATE INDEX IF NOT EXISTS idx_propostas_status_updated_at
  ON public.propostas (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_propostas_corretor_updated_at
  ON public.propostas (corretor_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_chamados_user_updated_at
  ON public.chamados (user_id, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_chamados_created_at_status
  ON public.chamados (created_at DESC, status);

DO $$
BEGIN
  IF to_regclass('public.kanban_fichas') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_kanban_fichas_operador_updated_at
      ON public.kanban_fichas (operador_id, updated_at DESC, id DESC);
  END IF;
END $$;
