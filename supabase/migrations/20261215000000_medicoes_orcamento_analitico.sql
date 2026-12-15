-- Melhoria do módulo de medições: suporte a itens do orçamento analítico
-- Issue #243

-- 1. Adiciona referência ao orçamento analítico em medicoes_itens
ALTER TABLE public.medicoes_itens
  ADD COLUMN IF NOT EXISTS orcamento_atividade_id uuid
    REFERENCES public.orcamento_atividades(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS medicoes_itens_orcamento_atividade_idx
  ON public.medicoes_itens(orcamento_atividade_id)
  WHERE orcamento_atividade_id IS NOT NULL;

-- 2. RPC que retorna o escopo analítico de uma obra (etapas → atividades),
--    calculando o percentual acumulado já medido via medicoes_itens.
CREATE OR REPLACE FUNCTION public.escopo_obra_analitico(p_obra_id uuid)
RETURNS TABLE(
  orcamento_atividade_id uuid,
  etapa_id               uuid,
  etapa_codigo           text,
  etapa_nome             text,
  atividade_codigo       text,
  descricao              text,
  unidade                text,
  quantidade             numeric,
  valor_unitario         numeric,
  percentual_executado   numeric,
  percentual_saldo       numeric
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH insumo_custo AS (
    SELECT
      ai.atividade_id,
      SUM(ai.coeficiente * ai.preco_unitario_centavos) / 100.0 AS custo_sem_bdi
    FROM orcamento_atividade_insumos ai
    GROUP BY ai.atividade_id
  ),
  pct_acumulado AS (
    SELECT
      mi.orcamento_atividade_id,
      SUM(mi.percentual_executado) AS pct_exec
    FROM medicoes_itens mi
    JOIN medicoes m ON m.id = mi.medicao_id
    WHERE m.status <> 'cancelada'
      AND mi.orcamento_atividade_id IS NOT NULL
    GROUP BY mi.orcamento_atividade_id
  )
  SELECT
    a.id,
    e.id,
    e.codigo,
    e.nome,
    a.codigo,
    a.descricao,
    a.unidade,
    a.quantidade,
    ROUND(
      COALESCE(ic.custo_sem_bdi, 0)
        * (1.0 + COALESCE(a.bdi_percentual, e.bdi_percentual, orc.bdi_geral, 0) / 100.0),
      2
    ) AS valor_unitario,
    LEAST(100.0,  COALESCE(pa.pct_exec, 0))                        AS percentual_executado,
    GREATEST(0.0, 100.0 - LEAST(100.0, COALESCE(pa.pct_exec, 0))) AS percentual_saldo
  FROM orcamentos orc
  INNER JOIN orcamento_etapas e     ON e.orcamento_id = orc.id
  INNER JOIN orcamento_atividades a ON a.etapa_id     = e.id
  LEFT JOIN  insumo_custo ic        ON ic.atividade_id = a.id
  LEFT JOIN  pct_acumulado pa       ON pa.orcamento_atividade_id = a.id
  WHERE orc.obra_id = p_obra_id
  ORDER BY orc.created_at DESC, e.ordem, a.ordem
$$;

GRANT EXECUTE ON FUNCTION public.escopo_obra_analitico(uuid) TO authenticated, service_role;
