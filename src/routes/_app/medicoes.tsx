import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFieldArray, useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Database, FileOutput, Loader2, Plus, Pencil, ScrollText, Trash2, Ruler, X, Boxes } from "lucide-react";

import { supabase } from "@/integrations/supabase/client.custom";
import { useAuth } from "@/hooks/use-auth";
import {
  medicaoSchema, type MedicaoFormValues, type StatusMedicao,
  STATUS_MEDICAO_LABEL, STATUS_MEDICAO_BADGE, statusMedicaoEnum,
} from "@/lib/medicoes.schema";
import { cn } from "@/lib/utils";
import { MedicaoRelatorio } from "@/components/medicoes/medicao-relatorio";
import {
  ReferenciaCustosPicker,
  type ReferenciaCustoSelecionada,
} from "@/components/referencias/referencia-custos-picker";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_app/medicoes")({
  validateSearch: (search: Record<string, unknown>) => ({
    obraId: typeof search.obraId === "string" ? search.obraId : undefined,
  }),
  component: MedicoesPage,
});

interface MedicaoRow {
  id: string; numero: string; obra_id: string; contrato_id: string | null;
  periodo_inicio: string; periodo_fim: string;
  percentual_total: number; percentual_anterior?: number; percentual_disponivel?: number; valor_total: number;
  status: StatusMedicao; observacoes: string | null;
}
interface MedicaoItemRow {
  id: string;
  descricao: string; unidade: string | null;
  qtd_contratada: number; qtd_executada: number;
  valor_unitario: number; valor_total: number;
  referencia_id: string | null;
  fonte_referencia: "sinapi" | "sicro" | null;
  tipo_referencia: "insumo" | "composicao" | null;
  codigo_referencia: string | null;
  referencia_uf: string | null;
  referencia_mes: string | null;
  proposta_item_id: string | null;
  orcamento_atividade_id: string | null;
  etapa_codigo: string | null; etapa_nome: string | null;
  item_codigo: string | null; item_nome: string | null; subitem_codigo: string | null;
  percentual_executado: number;
}
interface ObraOpt { id: string; numero: string; nome: string }
interface ContratoOpt { id: string; numero: string; titulo: string }
interface EscopoItem {
  proposta_item_id: string | null;
  orcamento_atividade_id?: string | null;
  etapa_codigo: string | null; etapa_nome: string | null;
  item_codigo: string | null; item_nome: string | null;
  subitem_codigo: string | null; descricao: string; unidade: string | null;
  quantidade: number; valor_unitario: number;
  percentual_executado: number; percentual_saldo: number;
}
interface EscopoAnaliticoItem {
  orcamento_atividade_id: string;
  etapa_id: string;
  etapa_codigo: string | null;
  etapa_nome: string | null;
  atividade_codigo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number;
  valor_unitario: number;
  percentual_executado: number;
  percentual_saldo: number;
}

const fmtBRL = (v: number | null | undefined) =>
  (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const EMPTY: MedicaoFormValues = {
  obra_id: "", contrato_id: null,
  periodo_inicio: "", periodo_fim: "",
  percentual_total: 0, status: "rascunho", observacoes: "",
  itens: [{ descricao: "", unidade: "", qtd_contratada: 0, qtd_executada: 0, valor_unitario: 0, percentual_nesta_medicao: 0, percentual_executado: 0 }],
};

function MedicoesPage() {
  const searchParams = Route.useSearch();
  const { perfil } = useAuth();
  const qc = useQueryClient();
  const podeEditar =
    perfil?.perfil === "admin" || perfil?.perfil === "diretor" || perfil?.perfil === "engenharia";
  const podeExcluir = perfil?.perfil === "admin" || perfil?.perfil === "diretor";

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<MedicaoRow | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [relatorioTarget, setRelatorioTarget] = useState<MedicaoRow | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | StatusMedicao>("all");
  const [obraFilter, setObraFilter] = useState<string>(searchParams.obraId ?? "all");

  useEffect(() => {
    if (searchParams.obraId) setObraFilter(searchParams.obraId);
  }, [searchParams.obraId]);

  const { data: medicoes, isLoading } = useQuery({
    queryKey: ["medicoes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("medicoes").select("*").order("numero", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MedicaoRow[];
    },
  });

  const { data: obras } = useQuery({
    queryKey: ["obras-opt-med"],
    queryFn: async () => {
      const { data, error } = await supabase.from("obras").select("id,numero,nome").order("nome");
      if (error) throw error;
      return (data ?? []) as ObraOpt[];
    },
  });
  const { data: contratos } = useQuery({
    queryKey: ["contratos-opt-med"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contratos").select("id,numero,titulo").order("created_at",{ascending:false});
      if (error) throw error;
      return (data ?? []) as ContratoOpt[];
    },
  });

  const obrasMap = useMemo(() => {
    const m: Record<string, ObraOpt> = {};
    (obras ?? []).forEach((o) => { m[o.id] = o; });
    return m;
  }, [obras]);

  const filtradas = useMemo(() => {
    if (!medicoes) return [];
    let list = medicoes;
    if (statusFilter !== "all") list = list.filter((m) => m.status === statusFilter);
    if (obraFilter !== "all") list = list.filter((m) => m.obra_id === obraFilter);
    return list;
  }, [medicoes, statusFilter, obraFilter]);

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("medicoes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Medição excluída");
      qc.invalidateQueries({ queryKey: ["medicoes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 justify-between">
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              {statusMedicaoEnum.options.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_MEDICAO_LABEL[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={obraFilter} onValueChange={setObraFilter}>
            <SelectTrigger className="w-56"><SelectValue placeholder="Todas as obras" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as obras</SelectItem>
              {(obras ?? []).map((o) => (
                <SelectItem key={o.id} value={o.id}>{o.numero} — {o.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {podeEditar && (
          <Button onClick={() => { setEditTarget(null); setFormOpen(true); }} className="gap-2">
            <Plus className="size-4" /> Nova medição
          </Button>
        )}
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Número</TableHead>
              <TableHead>Obra</TableHead>
              <TableHead>Período</TableHead>
              <TableHead>%</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={7}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
            ) : filtradas.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                <Ruler className="size-8 mx-auto mb-2 opacity-50" />
                Nenhuma medição encontrada
              </TableCell></TableRow>
            ) : filtradas.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-mono text-xs">{m.numero}</TableCell>
                <TableCell className="text-sm">
                  {obrasMap[m.obra_id]?.numero ?? "—"} <span className="text-muted-foreground">{obrasMap[m.obra_id]?.nome ?? ""}</span>
                </TableCell>
                <TableCell className="text-xs">
                  {new Date(m.periodo_inicio + "T00:00").toLocaleDateString("pt-BR")}
                  {" → "}
                  {new Date(m.periodo_fim + "T00:00").toLocaleDateString("pt-BR")}
                </TableCell>
                <TableCell className="font-mono text-xs">{Number(m.percentual_total).toFixed(2)}%</TableCell>
                <TableCell>
                  <Badge className={cn(STATUS_MEDICAO_BADGE[m.status])}>
                    {STATUS_MEDICAO_LABEL[m.status]}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono">{fmtBRL(m.valor_total)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon" variant="ghost" className="size-8" title="Gerar relatório para cliente"
                      onClick={() => setRelatorioTarget(m)}>
                      <FileOutput className="size-3.5" />
                    </Button>
                    {podeEditar && (
                      <Button size="icon" variant="ghost" className="size-8"
                        onClick={() => { setEditTarget(m); setFormOpen(true); }}>
                        <Pencil className="size-3.5" />
                      </Button>
                    )}
                    {podeExcluir && (
                      <Button size="icon" variant="ghost" className="size-8 text-destructive"
                        onClick={() => setDeleteId(m.id)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <MedicaoFormDialog
        open={formOpen}
        onOpenChange={(o) => { setFormOpen(o); if (!o) setEditTarget(null); }}
        target={editTarget}
        obras={obras ?? []}
        contratos={contratos ?? []}
        onSuccess={() => qc.invalidateQueries({ queryKey: ["medicoes"] })}
      />

      <MedicaoRelatorio
        medicao={relatorioTarget}
        open={!!relatorioTarget}
        onOpenChange={(o) => { if (!o) setRelatorioTarget(null); }}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir medição?</AlertDialogTitle>
            <AlertDialogDescription>Os itens da medição serão removidos junto.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (deleteId) deleteMutation.mutate(deleteId); setDeleteId(null); }}
            >Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MedicaoFormDialog({
  open, onOpenChange, target, obras, contratos, onSuccess,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: MedicaoRow | null;
  obras: ObraOpt[];
  contratos: ContratoOpt[];
  onSuccess: () => void;
}) {
  const somenteLeitura = !!target && target.status === "faturada";
  const { user } = useAuth();
  const form = useForm<MedicaoFormValues>({
    resolver: zodResolver(medicaoSchema),
    defaultValues: EMPTY,
  });
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: "itens" });
  const [referenciaOpen, setReferenciaOpen] = useState(false);
  const [orcamentoPickerOpen, setOrcamentoPickerOpen] = useState(false);
  const [valorContratadoTotal, setValorContratadoTotal] = useState(0);
  const [carregandoEscopo, setCarregandoEscopo] = useState(false);
  const [escopoConcluido, setEscopoConcluido] = useState(false);
  const itensWatch = form.watch("itens");

  const buscarEscopo = async (obraId: string) => {
    const { data, error } = await supabase.rpc("escopo_obra", { p_obra_id: obraId });
    if (error) throw error;
    return (data ?? []) as EscopoItem[];
  };

  const buscarEscopoAnalitico = async (obraId: string) => {
    const { data, error } = await (supabase as any).rpc("escopo_obra_analitico", { p_obra_id: obraId });
    if (error) throw error;
    return (data ?? []) as EscopoAnaliticoItem[];
  };

  const carregarEscopoNovaObra = async (obraId: string) => {
    setCarregandoEscopo(true);
    try {
      let escopo: EscopoItem[] = await buscarEscopo(obraId);
      let isAnalitico = false;

      if (escopo.length === 0) {
        const analitico = await buscarEscopoAnalitico(obraId).catch(() => [] as EscopoAnaliticoItem[]);
        if (analitico.length > 0) {
          isAnalitico = true;
          escopo = analitico.map((a) => ({
            proposta_item_id: null,
            orcamento_atividade_id: a.orcamento_atividade_id,
            etapa_codigo: a.etapa_codigo,
            etapa_nome: a.etapa_nome,
            item_codigo: a.atividade_codigo,
            item_nome: null,
            subitem_codigo: null,
            descricao: a.descricao,
            unidade: a.unidade,
            quantidade: a.quantidade,
            valor_unitario: a.valor_unitario,
            percentual_executado: a.percentual_executado,
            percentual_saldo: a.percentual_saldo,
          }));
        }
      }

      setValorContratadoTotal(escopo.reduce(
        (total, item) => total + Number(item.quantidade ?? 0) * Number(item.valor_unitario ?? 0), 0,
      ));
      const pendentes = escopo
        .filter((item) => Number(item.percentual_saldo ?? 0) > 0)
        .map((item) => {
          const anterior = Number(item.percentual_executado ?? 0);
          return {
            descricao: item.descricao,
            unidade: item.unidade ?? "",
            qtd_contratada: Number(item.quantidade),
            qtd_executada: 0,
            valor_unitario: Number(item.valor_unitario),
            proposta_item_id: item.proposta_item_id ?? null,
            orcamento_atividade_id: item.orcamento_atividade_id ?? null,
            etapa_codigo: item.etapa_codigo,
            etapa_nome: item.etapa_nome,
            item_codigo: item.item_codigo,
            item_nome: item.item_nome,
            subitem_codigo: item.subitem_codigo,
            percentual_anterior_item: anterior,
            percentual_nesta_medicao: 0,
            percentual_executado: anterior,
          };
        });
      const concluido = escopo.length > 0 && pendentes.length === 0;
      setEscopoConcluido(concluido);
      replace(concluido ? [] : (pendentes.length ? pendentes : EMPTY.itens));
      if (concluido) {
        toast.info("Todos os itens desta obra já foram executados em 100%.");
      } else if (isAnalitico && pendentes.length > 0) {
        toast.info("Itens carregados do orçamento analítico. Use \"Do Orçamento\" para selecionar manualmente.");
      }
    } catch (e) {
      toast.error(`Não foi possível carregar os itens da obra: ${(e as Error).message}`);
      replace(EMPTY.itens);
      setValorContratadoTotal(0);
      setEscopoConcluido(false);
    } finally {
      setCarregandoEscopo(false);
    }
  };

  const importarDoProjeto3D = async () => {
    const obraId = form.getValues("obra_id");
    if (!obraId) {
      toast.error("Selecione uma obra primeiro para importar os quantitativos do 3D.");
      return;
    }
    try {
      const { data, error } = await supabase
        .from("obra_projetos_cad")
        .select("quantitativos_calculados, config_bdi")
        .eq("obra_id", obraId)
        .maybeSingle();

      if (error) throw error;
      if (!data || !data.quantitativos_calculados) {
        toast.info("Esta obra ainda não possui projeto 3D salvo com quantitativos calculados.");
        return;
      }

      const quantitativos = data.quantitativos_calculados as any;
      const itensBim = quantitativos.itens || [];
      const bdiTaxa = quantitativos.bdiTaxa || 0;

      if (itensBim.length === 0) {
        toast.info("O projeto 3D desta obra não possui paredes ou serviços para quantificar.");
        return;
      }

      const novosItens = itensBim.map((it: any) => {
        const precoComBdi = (Number(it.precoUnitario) || 0) * (1 + bdiTaxa / 100);
        return {
          descricao: it.descricao,
          unidade: it.unidade || "un",
          qtd_contratada: Number(it.quantidade) || 1,
          qtd_executada: Number(it.quantidade) || 1,
          valor_unitario: Number(precoComBdi.toFixed(2)),
          referencia_id: null,
          fonte_referencia: it.codigoSinapi ? ("sinapi" as const) : null,
          tipo_referencia: null,
          codigo_referencia: it.codigoSinapi || it.codigo,
          referencia_uf: null,
          referencia_mes: null,
          proposta_item_id: null,
          orcamento_atividade_id: null,
          etapa_codigo: "BIM-3D",
          etapa_nome: "Projeto 3D",
          item_codigo: it.codigo,
          item_nome: it.tipoItem || "Serviço",
          subitem_codigo: null,
          percentual_anterior_item: 0,
          percentual_nesta_medicao: 0,
          percentual_executado: 100,
        };
      });

      if (fields.length === 1 && !form.getValues("itens.0.descricao")) {
        replace(novosItens);
      } else {
        novosItens.forEach((ni: any) => append(ni));
      }

      toast.success(`${novosItens.length} itens do Projeto 3D importados com sucesso!`);
    } catch (e: any) {
      toast.error(`Erro ao importar quantitativos do 3D: ${e.message}`);
    }
  };

  const adicionarReferencia = (referencia: ReferenciaCustoSelecionada) => {
    const novoItem = {
      descricao: referencia.descricao,
      unidade: referencia.unidade,
      qtd_contratada: 1,
      qtd_executada: 0,
      percentual_nesta_medicao: 0,
      percentual_executado: 0,
      valor_unitario: referencia.valorUnitario,
      referencia_id: referencia.id,
      fonte_referencia: referencia.fonte,
      tipo_referencia: referencia.tipo,
      codigo_referencia: referencia.codigo,
      referencia_uf: referencia.uf,
      referencia_mes: referencia.competencia,
    };
    if (fields.length === 1 && !form.getValues("itens.0.descricao")) replace([novoItem]);
    else append(novoItem);
  };

  const adicionarDoOrcamento = (novos: Array<Record<string, any>>) => {
    if (fields.length === 1 && !form.getValues("itens.0.descricao")) {
      replace(novos as any);
    } else {
      novos.forEach((ni) => append(ni as any));
    }
  };

  const idsAtividadesNaForm = useMemo(
    () => new Set((itensWatch ?? []).map((it) => it?.orcamento_atividade_id).filter(Boolean) as string[]),
    [itensWatch],
  );

  const totalCalc = useMemo(
    () => (itensWatch ?? []).reduce(
      (s, it) => {
        const contratado = Number(it?.qtd_contratada) || 0;
        const temVinculo = !!(it?.proposta_item_id || it?.orcamento_atividade_id);
        let executado: number;
        if (temVinculo) {
          executado = contratado * (Number(it?.percentual_nesta_medicao) || 0) / 100;
        } else {
          const percentualAtual = Number(it?.percentual_executado) || 0;
          const percentualAnterior = Number(it?.percentual_anterior_item) || 0;
          const percentualMedicao = Math.max(0, percentualAtual - percentualAnterior);
          executado = percentualMedicao > 0
            ? contratado * percentualMedicao / 100
            : Number(it?.qtd_executada) || 0;
        }
        return s + executado * (Number(it?.valor_unitario) || 0);
      },
      0,
    ),
    [itensWatch],
  );
  const valorContratadoCalc = useMemo(
    () => (itensWatch ?? []).reduce(
      (s, it) => s + (Number(it?.qtd_contratada) || 0) * (Number(it?.valor_unitario) || 0),
      0,
    ),
    [itensWatch],
  );
  const baseContratadaCalculo = valorContratadoTotal > 0 ? valorContratadoTotal : valorContratadoCalc;
  const percentualCalc = baseContratadaCalculo > 0
    ? Math.min(100, totalCalc / baseContratadaCalculo * 100)
    : 0;

  useEffect(() => {
    if (!open) return;
    if (target) {
      (async () => {
        try {
          const [{ data, error }, escopoProposta, escopoAnalitico] = await Promise.all([
            supabase.from("medicoes_itens").select("*").eq("medicao_id", target.id).order("created_at"),
            buscarEscopo(target.obra_id).catch(() => [] as EscopoItem[]),
            buscarEscopoAnalitico(target.obra_id).catch(() => [] as EscopoAnaliticoItem[]),
          ]);
          if (error) throw error;
          const escopoMap = new Map(
            escopoProposta
              .filter((item) => item.proposta_item_id)
              .map((item) => [item.proposta_item_id!, item]),
          );
          const escopoAnaliticoMap = new Map(
            escopoAnalitico.map((item) => [item.orcamento_atividade_id, item]),
          );
          setValorContratadoTotal(escopoProposta.reduce(
            (total, item) => total + Number(item.quantidade ?? 0) * Number(item.valor_unitario ?? 0), 0,
          ));
          setEscopoConcluido(false);
          const itens = ((data ?? []) as MedicaoItemRow[]).map((i) => {
            // Para itens de proposta: percentual_executado acumulado vem do escopo
            const pctAcumProposta = i.proposta_item_id
              ? Number(escopoMap.get(i.proposta_item_id)?.percentual_executado ?? i.percentual_executado ?? 0)
              : null;
            // Para itens analíticos: percentual_executado acumulado vem do escopo analítico
            const pctAcumAnalitico = i.orcamento_atividade_id
              ? Number(escopoAnaliticoMap.get(i.orcamento_atividade_id)?.percentual_executado ?? i.percentual_executado ?? 0)
              : null;
            const pctAcum = pctAcumProposta ?? pctAcumAnalitico ?? Number(i.percentual_executado ?? 0);
            // O valor guardado em DB é o incremento desta medição
            const pctNesta = (i.proposta_item_id || i.orcamento_atividade_id)
              ? Number(i.percentual_executado ?? 0)
              : 0;
            const pctAnterior = Math.max(0, pctAcum - pctNesta);
            return {
              descricao: i.descricao, unidade: i.unidade ?? "",
              qtd_contratada: Number(i.qtd_contratada),
              qtd_executada: Number(i.qtd_executada),
              valor_unitario: Number(i.valor_unitario),
              referencia_id: i.referencia_id,
              fonte_referencia: i.fonte_referencia,
              tipo_referencia: i.tipo_referencia,
              codigo_referencia: i.codigo_referencia,
              referencia_uf: i.referencia_uf,
              referencia_mes: i.referencia_mes,
              proposta_item_id: i.proposta_item_id,
              orcamento_atividade_id: i.orcamento_atividade_id,
              etapa_codigo: i.etapa_codigo, etapa_nome: i.etapa_nome,
              item_codigo: i.item_codigo, item_nome: i.item_nome,
              subitem_codigo: i.subitem_codigo,
              percentual_anterior_item: pctAnterior,
              percentual_nesta_medicao: pctNesta,
              percentual_executado: pctAcum,
            };
          });
          form.reset({
            obra_id: target.obra_id,
            contrato_id: target.contrato_id,
            periodo_inicio: target.periodo_inicio,
            periodo_fim: target.periodo_fim,
            percentual_total: Number(target.percentual_total),
            status: target.status,
            observacoes: target.observacoes ?? "",
            itens: itens.length ? itens : EMPTY.itens,
          });
        } catch (e) {
          toast.error(`Não foi possível carregar a medição: ${(e as Error).message}`);
        }
      })();
    } else {
      form.reset(EMPTY);
      setValorContratadoTotal(0);
      setEscopoConcluido(false);
    }
  }, [open, target, form]);

  const onSubmit = async (values: MedicaoFormValues) => {
    if (somenteLeitura) {
      toast.info("Medições faturadas não podem ser alteradas.");
      return;
    }
    try {
      const houveAvanco = values.itens.some((item) =>
        (item.proposta_item_id || item.orcamento_atividade_id)
          ? Number(item.percentual_executado || 0) > Number(item.percentual_anterior_item || 0)
          : Number(item.qtd_executada || 0) > 0,
      );
      if (!houveAvanco) {
        throw new Error("Informe o avanço de pelo menos um item nesta medição.");
      }
      const baseMed = {
        obra_id: values.obra_id,
        contrato_id: values.contrato_id || null,
        periodo_inicio: values.periodo_inicio,
        periodo_fim: values.periodo_fim,
        percentual_total: Number(percentualCalc.toFixed(2)),
        status: values.status,
        observacoes: values.observacoes || null,
      };

      let medicaoId: string;
      if (target) {
        const { error } = await supabase.from("medicoes").update(baseMed).eq("id", target.id);
        if (error) throw error;
        medicaoId = target.id;
        await supabase.from("medicoes_itens").delete().eq("medicao_id", medicaoId);
      } else {
        const { data, error } = await supabase.from("medicoes")
          .insert({ ...baseMed, created_by: user?.id ?? null }).select("id").single();
        if (error) throw error;
        medicaoId = data!.id;
      }

      const itens = values.itens.map((i) => {
        const percentualAcumulado = Number(i.percentual_executado || 0);
        const percentualAnterior = Number(i.percentual_anterior_item || 0);
        if (percentualAcumulado < percentualAnterior) {
          throw new Error(`O item "${i.descricao}" não pode ficar abaixo de ${percentualAnterior.toLocaleString("pt-BR")}% já executado.`);
        }
        const percentualMedicao = percentualAcumulado - percentualAnterior;
        const qtdExecutada = percentualMedicao > 0
          ? Number(i.qtd_contratada || 0) * percentualMedicao / 100
          : Number(i.qtd_executada || 0);
        return {
          medicao_id: medicaoId,
          descricao: i.descricao,
          unidade: i.unidade || null,
          qtd_contratada: i.qtd_contratada,
          qtd_executada: qtdExecutada,
          valor_unitario: i.valor_unitario,
          valor_total: Number(qtdExecutada * (i.valor_unitario || 0)),
          referencia_id: i.referencia_id || null,
          fonte_referencia: i.fonte_referencia || null,
          tipo_referencia: i.tipo_referencia || null,
          codigo_referencia: i.codigo_referencia || null,
          referencia_uf: i.referencia_uf || null,
          referencia_mes: i.referencia_mes || null,
          proposta_item_id: i.proposta_item_id || null,
          orcamento_atividade_id: i.orcamento_atividade_id || null,
          etapa_codigo: i.etapa_codigo || null, etapa_nome: i.etapa_nome || null,
          item_codigo: i.item_codigo || null, item_nome: i.item_nome || null,
          subitem_codigo: i.subitem_codigo || null,
          percentual_executado: percentualMedicao,
        };
      });
      const { error: iErr } = await (supabase as any).from("medicoes_itens").insert(itens);
      if (iErr) throw iErr;

      toast.success(target ? "Medição atualizada" : "Medição criada");
      onSuccess();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onInvalid = (errors: FieldErrors<MedicaoFormValues>) => {
    const itemError = errors.itens?.find?.((item) => item?.descricao?.message || item?.qtd_contratada?.message || item?.valor_unitario?.message);
    const message = errors.obra_id?.message
      || errors.periodo_inicio?.message
      || errors.periodo_fim?.message
      || errors.itens?.root?.message
      || itemError?.descricao?.message
      || itemError?.qtd_contratada?.message
      || itemError?.valor_unitario?.message
      || "Revise os campos obrigatórios da medição.";
    toast.error(String(message));
  };

  const submitting = form.formState.isSubmitting;
  const obraIdAtual = form.watch("obra_id");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{somenteLeitura ? "Visualizar medição" : (target ? "Editar medição" : "Nova medição")}</DialogTitle>
          <DialogDescription>Boletim de medição da obra.</DialogDescription>
          {target && <p className="text-sm text-muted-foreground">Já executado: <b>{Number(target.percentual_anterior ?? 0).toLocaleString("pt-BR")}%</b> · Saldo disponível: <b>{Number(target.percentual_disponivel ?? 100).toLocaleString("pt-BR")}%</b></p>}
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <FormField control={form.control} name="obra_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Obra *</FormLabel>
                  <Select value={field.value || ""} onValueChange={(value) => {
                    field.onChange(value);
                    if (!target) void carregarEscopoNovaObra(value);
                  }} disabled={!!target || carregandoEscopo}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Selecione…" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {obras.map((o) => <SelectItem key={o.id} value={o.id}>{o.numero} — {o.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="contrato_id" render={({ field }) => (
                <FormItem>
                  <FormLabel>Contrato</FormLabel>
                  <Select value={field.value ?? "none"} onValueChange={(v) => field.onChange(v === "none" ? null : v)}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="none">— Nenhum —</SelectItem>
                      {contratos.map((c) => <SelectItem key={c.id} value={c.id}>{c.numero} — {c.titulo}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="status" render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {statusMedicaoEnum.options.map((s) => (
                        <SelectItem key={s} value={s}>{STATUS_MEDICAO_LABEL[s]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              <FormField control={form.control} name="periodo_inicio" render={({ field }) => (
                <FormItem><FormLabel>Início *</FormLabel>
                  <FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="periodo_fim" render={({ field }) => (
                <FormItem><FormLabel>Fim *</FormLabel>
                  <FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="space-y-2">
                <label className="text-sm font-medium leading-none">% executado nesta medição</label>
                <div className="rounded-md border bg-muted px-3 py-2 text-sm font-medium">
                  {percentualCalc.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% (calculado automaticamente)
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-semibold">Itens medidos *</label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline"
                    className="gap-1 border-blue-500/30 text-blue-700 hover:bg-blue-50"
                    disabled={escopoConcluido || !obraIdAtual}
                    onClick={() => setOrcamentoPickerOpen(true)}>
                    <ScrollText className="size-3.5 text-blue-600" /> Do Orçamento
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="gap-1 border-emerald-500/30 text-emerald-700 hover:bg-emerald-50"
                    disabled={escopoConcluido}
                    onClick={importarDoProjeto3D}>
                    <Boxes className="size-3.5 text-emerald-600" /> Do Projeto 3D
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="gap-1"
                    disabled={escopoConcluido}
                    onClick={() => setReferenciaOpen(true)}>
                    <Database className="size-3.5" /> SINAPI/SICRO
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="gap-1"
                    disabled={escopoConcluido}
                    onClick={() => append({ descricao: "", unidade: "", qtd_contratada: 0, qtd_executada: 0, valor_unitario: 0, percentual_anterior_item: 0, percentual_nesta_medicao: 0, percentual_executado: 0 })}>
                    <Plus className="size-3.5" /> Adicionar
                  </Button>
                </div>
              </div>
              <div className="space-y-2 overflow-x-auto pb-1">
                {fields.map((f, idx) => {
                  const it = itensWatch?.[idx];
                  const temVinculo = !!(it?.proposta_item_id || it?.orcamento_atividade_id);
                  const percentualAnterior = Number(it?.percentual_anterior_item) || 0;
                  const percentualNesta = Number(it?.percentual_nesta_medicao) || 0;
                  const percentualAcum = temVinculo
                    ? percentualAnterior + percentualNesta
                    : Number(it?.percentual_executado) || 0;
                  const percentualMedicao = temVinculo
                    ? percentualNesta
                    : Math.max(0, percentualAcum - percentualAnterior);
                  const sub = (Number(it?.qtd_contratada) || 0) * percentualMedicao / 100 * (Number(it?.valor_unitario) || 0);
                  return (
                    <div key={f.id} className="min-w-[820px] rounded-md border p-2">
                      <div className="text-[10px] font-semibold text-muted-foreground mb-1">
                        {[it?.etapa_codigo, it?.etapa_nome, it?.item_codigo, it?.item_nome].filter(Boolean).join(" · ") || "Item"}
                      </div>
                      <div className="grid grid-cols-[minmax(150px,1fr)_64px_82px_82px_88px_100px_110px_36px] gap-2 items-end">
                        <FormField control={form.control} name={`itens.${idx}.descricao`} render={({ field }) => (
                          <FormItem className="!mb-0"><FormControl><Input placeholder="Descrição" {...field} disabled={temVinculo && somenteLeitura} className="h-7 text-xs" /></FormControl></FormItem>
                        )} />
                        <FormField control={form.control} name={`itens.${idx}.unidade`} render={({ field }) => (
                          <FormItem className="!mb-0"><FormControl><Input placeholder="un" {...field} disabled={temVinculo} className="h-7 text-xs w-14" /></FormControl></FormItem>
                        )} />
                        <FormField control={form.control} name={`itens.${idx}.qtd_contratada`} render={({ field }) => (
                          <FormItem className="!mb-0"><FormLabel className="text-[10px]">Contrat</FormLabel><FormControl><Input type="number" step="0.01" placeholder="T" {...field} disabled={temVinculo || (!!it?.qtd_executada && Number(it.qtd_executada) > 0)} className="h-7 text-xs" /></FormControl></FormItem>
                        )} />
                        <FormField control={form.control} name={`itens.${idx}.qtd_executada`} render={({ field }) => (
                          <FormItem className="!mb-0"><FormLabel className="text-[10px]">Exec</FormLabel><FormControl><Input type="number" step="0.0001" placeholder="J" {...field} disabled={temVinculo || (!!field.value && Number(field.value) > 0)} className="h-7 text-xs" /></FormControl></FormItem>
                        )} />

                        {/* Campo % — incremental para itens vinculados, acumulado para livres */}
                        {temVinculo ? (
                          <FormField control={form.control} name={`itens.${idx}.percentual_nesta_medicao`} render={({ field }) => {
                            const saldoMax = Math.max(0, 100 - percentualAnterior);
                            return (
                              <FormItem className="!mb-0">
                                <FormLabel className="text-[10px]">% nesta med.</FormLabel>
                                <FormControl>
                                  <Input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0"
                                    value={field.value ?? ""}
                                    onChange={(event) => {
                                      const texto = event.target.value.replace(",", ".");
                                      if (texto !== "" && !/^\d{0,3}(?:\.\d{0,2})?$/.test(texto)) return;
                                      field.onChange(texto);
                                      const nesta = Number(texto) || 0;
                                      const novoAcum = Math.min(100, percentualAnterior + nesta);
                                      form.setValue(`itens.${idx}.percentual_executado`, novoAcum, { shouldDirty: true });
                                      const contratado = Number(form.getValues(`itens.${idx}.qtd_contratada`) || 0);
                                      form.setValue(`itens.${idx}.qtd_executada`, Number((contratado * nesta / 100).toFixed(4)), { shouldDirty: true });
                                    }}
                                    onBlur={(event) => {
                                      field.onBlur();
                                      const digitado = Number(event.target.value.replace(",", "."));
                                      const nesta = Math.min(saldoMax, Math.max(0, Number.isFinite(digitado) ? digitado : 0));
                                      field.onChange(nesta);
                                      form.setValue(`itens.${idx}.percentual_executado`, percentualAnterior + nesta, { shouldDirty: true });
                                      const contratado = Number(form.getValues(`itens.${idx}.qtd_contratada`) || 0);
                                      form.setValue(`itens.${idx}.qtd_executada`, Number((contratado * nesta / 100).toFixed(4)), { shouldDirty: true });
                                    }}
                                    className="h-7 text-xs"
                                    disabled={somenteLeitura}
                                  />
                                </FormControl>
                                {percentualAnterior > 0 || percentualNesta > 0 ? (
                                  <div className="flex flex-col text-[10px] text-muted-foreground leading-tight mt-0.5">
                                    <span>Ant: {percentualAnterior.toFixed(1)}%</span>
                                    <span>Acum: {(percentualAnterior + percentualNesta).toFixed(1)}%</span>
                                  </div>
                                ) : null}
                              </FormItem>
                            );
                          }} />
                        ) : (
                          <FormField control={form.control} name={`itens.${idx}.percentual_executado`} render={({ field }) => (
                            <FormItem className="!mb-0"><FormLabel className="text-[10px]">% acum.</FormLabel><FormControl><Input
                              type="text"
                              inputMode="decimal"
                              placeholder="%"
                              value={field.value ?? ""}
                              onChange={(event) => {
                                const texto = event.target.value.replace(",", ".");
                                if (texto !== "" && !/^\d{0,3}(?:\.\d{0,2})?$/.test(texto)) return;
                                field.onChange(texto);
                                const percentual = Number(texto);
                                if (!Number.isFinite(percentual)) return;
                                const contratado = Number(form.getValues(`itens.${idx}.qtd_contratada`) || 0);
                                form.setValue(`itens.${idx}.qtd_executada`, contratado * Math.max(0, percentual - percentualAnterior) / 100, { shouldDirty: true });
                              }}
                              onBlur={(event) => {
                                field.onBlur();
                                const digitado = Number(event.target.value.replace(",", "."));
                                const percentual = Math.min(100, Math.max(percentualAnterior, Number.isFinite(digitado) ? digitado : percentualAnterior));
                                field.onChange(percentual);
                                const contratado = Number(form.getValues(`itens.${idx}.qtd_contratada`) || 0);
                                form.setValue(`itens.${idx}.qtd_executada`, contratado * (percentual - percentualAnterior) / 100, { shouldDirty: true });
                              }}
                              className="h-7 text-xs"
                            /></FormControl></FormItem>
                          )} />
                        )}

                        <FormField control={form.control} name={`itens.${idx}.valor_unitario`} render={({ field }) => (
                          <FormItem className="!mb-0"><FormLabel className="text-[10px]">Unit.</FormLabel><FormControl><Input type="number" step="0.01" placeholder="R$" {...field} disabled={temVinculo} className="h-7 text-xs" /></FormControl></FormItem>
                        )} />
                        <div className="h-7 flex items-center justify-end text-xs font-mono">{fmtBRL(sub)}</div>
                        <Button type="button" size="icon" variant="ghost" className="text-destructive"
                          disabled={temVinculo}
                          title={temVinculo ? "Item contratado não pode ser removido" : "Remover item"}
                          onClick={() => remove(idx)}><X className="size-4" /></Button>
                      </div>
                      {!temVinculo && percentualAnterior > 0 && (
                        <p className="mt-1 text-[10px] text-muted-foreground">Executado anteriormente: {percentualAnterior.toLocaleString("pt-BR")}% · Avanço nesta medição: {percentualMedicao.toLocaleString("pt-BR")}%</p>
                      )}
                    </div>
                  );
                })}
              </div>
              {escopoConcluido && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  Todos os itens contratados desta obra já atingiram 100%. Não há saldo disponível para uma nova medição.
                </div>
              )}
              <div className="flex justify-end mt-3 text-sm">
                <span className="text-muted-foreground mr-2">Total:</span>
                <span className="font-mono font-semibold">{fmtBRL(totalCalc)}</span>
              </div>
            </div>

            <FormField control={form.control} name="observacoes" render={({ field }) => (
              <FormItem><FormLabel>Observações</FormLabel>
                <FormControl><Textarea rows={2} {...field} /></FormControl><FormMessage /></FormItem>
            )} />

            <ReferenciaCustosPicker
              open={referenciaOpen}
              onOpenChange={setReferenciaOpen}
              onSelect={adicionarReferencia}
              title="Adicionar referência à medição"
            />

            <OrcamentoPicker
              open={orcamentoPickerOpen}
              onOpenChange={setOrcamentoPickerOpen}
              obraId={obraIdAtual}
              idsJaAdicionados={idsAtividadesNaForm}
              onAdicionar={adicionarDoOrcamento}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={submitting || carregandoEscopo || escopoConcluido || somenteLeitura}>{somenteLeitura ? "Medição faturada" : (submitting ? "Salvando…" : "Salvar")}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function OrcamentoPicker({
  open, onOpenChange, obraId, idsJaAdicionados, onAdicionar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  obraId: string;
  idsJaAdicionados: Set<string>;
  onAdicionar: (itens: Array<Record<string, any>>) => void;
}) {
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [etapasAbertas, setEtapasAbertas] = useState<Set<string>>(new Set());

  const { data: escopo, isLoading } = useQuery({
    queryKey: ["escopo-analitico", obraId],
    enabled: open && !!obraId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("escopo_obra_analitico", { p_obra_id: obraId });
      if (error) throw error;
      return (data ?? []) as EscopoAnaliticoItem[];
    },
  });

  const etapas = useMemo(() => {
    if (!escopo) return [];
    const map = new Map<string, { id: string; codigo: string; nome: string; atividades: EscopoAnaliticoItem[] }>();
    for (const item of escopo) {
      const key = item.etapa_id;
      if (!map.has(key)) map.set(key, { id: key, codigo: item.etapa_codigo ?? "", nome: item.etapa_nome ?? "", atividades: [] });
      map.get(key)!.atividades.push(item);
    }
    return Array.from(map.values());
  }, [escopo]);

  useEffect(() => {
    if (etapas.length > 0) setEtapasAbertas(new Set(etapas.map((e) => e.id)));
  }, [etapas]);

  const handleAdicionar = () => {
    if (!escopo) return;
    const itens = escopo
      .filter((a) => selecionados.has(a.orcamento_atividade_id))
      .map((a) => ({
        orcamento_atividade_id: a.orcamento_atividade_id,
        proposta_item_id: null,
        etapa_codigo: a.etapa_codigo,
        etapa_nome: a.etapa_nome,
        item_codigo: a.atividade_codigo,
        item_nome: null,
        subitem_codigo: null,
        descricao: a.descricao,
        unidade: a.unidade ?? "",
        qtd_contratada: Number(a.quantidade),
        qtd_executada: 0,
        valor_unitario: Number(a.valor_unitario),
        percentual_anterior_item: Number(a.percentual_executado),
        percentual_nesta_medicao: 0,
        percentual_executado: Number(a.percentual_executado),
      }));
    onAdicionar(itens);
    setSelecionados(new Set());
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setSelecionados(new Set()); onOpenChange(o); }}>
      <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-3">
          <DialogTitle>Selecionar itens do orçamento</DialogTitle>
          <DialogDescription>Escolha as atividades a serem medidas neste boletim.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 pb-2">
          {isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : etapas.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              Esta obra não possui orçamento analítico com etapas e atividades.
            </div>
          ) : (
            <div className="space-y-2">
              {etapas.map((etapa) => {
                const aberta = etapasAbertas.has(etapa.id);
                return (
                  <div key={etapa.id} className="rounded-md border">
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm font-semibold hover:bg-muted/50 rounded-md"
                      onClick={() => setEtapasAbertas((prev) => {
                        const next = new Set(prev);
                        if (next.has(etapa.id)) next.delete(etapa.id); else next.add(etapa.id);
                        return next;
                      })}
                    >
                      {aberta ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                      <span className="font-mono text-muted-foreground mr-1">{etapa.codigo}</span>
                      <span>{etapa.nome}</span>
                      <span className="ml-auto text-xs font-normal text-muted-foreground">
                        {etapa.atividades.length} atividade{etapa.atividades.length !== 1 ? "s" : ""}
                      </span>
                    </button>

                    {aberta && (
                      <div className="border-t">
                        <div className="grid grid-cols-[20px_minmax(100px,1fr)_52px_72px_90px_72px] gap-2 px-3 py-1 text-[10px] font-semibold text-muted-foreground">
                          <div />
                          <div>Descrição</div>
                          <div>Un</div>
                          <div className="text-right">Qtd</div>
                          <div className="text-right">R$/un</div>
                          <div className="text-right">% saldo</div>
                        </div>
                        {etapa.atividades.map((ativ) => {
                          const jaAdicionado = idsJaAdicionados.has(ativ.orcamento_atividade_id);
                          const semSaldo = Number(ativ.percentual_saldo) <= 0;
                          const desabilitado = jaAdicionado || semSaldo;
                          return (
                            <div
                              key={ativ.orcamento_atividade_id}
                              className={cn(
                                "grid grid-cols-[20px_minmax(100px,1fr)_52px_72px_90px_72px] gap-2 px-3 py-1.5 items-start border-t text-xs",
                                desabilitado && "opacity-50",
                              )}
                            >
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                disabled={desabilitado}
                                checked={selecionados.has(ativ.orcamento_atividade_id)}
                                onChange={(e) => setSelecionados((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(ativ.orcamento_atividade_id);
                                  else next.delete(ativ.orcamento_atividade_id);
                                  return next;
                                })}
                              />
                              <div>
                                {ativ.atividade_codigo && (
                                  <span className="font-mono text-muted-foreground mr-1">{ativ.atividade_codigo}</span>
                                )}
                                {ativ.descricao}
                                {jaAdicionado && <span className="ml-1 text-[10px] text-muted-foreground">(já adicionado)</span>}
                                {semSaldo && !jaAdicionado && <span className="ml-1 text-[10px] text-emerald-700">(100% executado)</span>}
                              </div>
                              <div className="text-muted-foreground">{ativ.unidade}</div>
                              <div className="text-right font-mono">
                                {Number(ativ.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                              </div>
                              <div className="text-right font-mono">
                                {fmtBRL(Number(ativ.valor_unitario))}
                              </div>
                              <div className={cn("text-right font-mono", Number(ativ.percentual_saldo) > 0 ? "text-blue-600" : "text-emerald-700")}>
                                {Number(ativ.percentual_saldo).toFixed(1)}%
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t">
          <Button type="button" variant="outline" onClick={() => { setSelecionados(new Set()); onOpenChange(false); }}>
            Cancelar
          </Button>
          <Button type="button" disabled={selecionados.size === 0} onClick={handleAdicionar}>
            Adicionar {selecionados.size > 0 ? `${selecionados.size} ` : ""}item{selecionados.size !== 1 ? "s" : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
