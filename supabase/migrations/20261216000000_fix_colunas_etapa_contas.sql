-- Hotfix: adiciona colunas de etapa e parcelamento em contas_pagar/contas_receber
-- que deveriam ter sido criadas em 20261031140000 mas não foram aplicadas no banco.
-- Todas as instruções usam IF NOT EXISTS para ser idempotentes.

ALTER TABLE public.contas_pagar
  ADD COLUMN IF NOT EXISTS etapa_id   uuid,
  ADD COLUMN IF NOT EXISTS etapa_nome text,
  ADD COLUMN IF NOT EXISTS parcelamento_id  uuid,
  ADD COLUMN IF NOT EXISTS parcela_atual    integer,
  ADD COLUMN IF NOT EXISTS total_parcelas   integer;

ALTER TABLE public.contas_receber
  ADD COLUMN IF NOT EXISTS etapa_id   uuid,
  ADD COLUMN IF NOT EXISTS etapa_nome text,
  ADD COLUMN IF NOT EXISTS parcelamento_id  uuid,
  ADD COLUMN IF NOT EXISTS parcela_atual    integer,
  ADD COLUMN IF NOT EXISTS total_parcelas   integer;

CREATE INDEX IF NOT EXISTS idx_cp_parcelamento ON public.contas_pagar(parcelamento_id) WHERE parcelamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cr_parcelamento ON public.contas_receber(parcelamento_id) WHERE parcelamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cp_etapa ON public.contas_pagar(obra_id, etapa_id) WHERE etapa_id IS NOT NULL;
