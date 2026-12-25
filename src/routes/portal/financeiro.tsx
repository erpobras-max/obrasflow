import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Loader2, DollarSign, Calendar, AlertTriangle, CheckCircle2, TrendingUp, ExternalLink, Clock } from "lucide-react";
import { format, isBefore, parseISO, startOfDay } from "date-fns";

import { supabase } from "@/integrations/supabase/client.custom";
import { usePortalContext } from "@/hooks/use-portal-context";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { type StatusReceber } from "@/lib/financeiro.schema";

// Labels e cores voltados para o cliente (diferentes do painel admin)
const PORTAL_STATUS_LABEL: Record<string, string> = {
  recebida: "Pago",
  aberta: "A vencer",
  atrasada: "Vencido",
  cancelada: "Cancelado",
};

const PORTAL_STATUS_BADGE: Record<string, string> = {
  recebida: "bg-emerald-100 text-emerald-800 border-emerald-200",
  aberta: "bg-blue-100 text-blue-800 border-blue-200",
  atrasada: "bg-red-100 text-red-800 border-red-200",
  cancelada: "bg-slate-100 text-slate-500 border-slate-200",
};

// Resolve status considerando a data (caso o backend não atualize automaticamente)
function resolverStatusPortal(status: StatusReceber, dataVencimento: string): string {
  if (status === "recebida" || status === "cancelada") return status;
  const hoje = startOfDay(new Date());
  const venc = startOfDay(parseISO(dataVencimento));
  if (isBefore(venc, hoje)) return "atrasada";
  return "aberta";
}

export const Route = createFileRoute("/portal/financeiro")({
  component: PortalFinanceiro,
});

interface ContaReceberRow {
  id: string;
  descricao: string;
  valor_total: number; // centavos
  data_vencimento: string;
  data_recebimento: string | null;
  valor_recebido: number | null; // centavos
  link_pagamento: string | null;
  status: StatusReceber;
}

const fmtBRL = (v: number | null | undefined) => {
  const val = (v ?? 0) / 100;
  return val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
};

function PortalFinanceiro() {
  const { obraId } = usePortalContext();
  const { user } = useAuth();

  // Fetch financial transactions for this obra (only accounts receivable, which represent what the client pays)
  const { data: contasReceber, isLoading, error } = useQuery({
    queryKey: ["portal-obra-financeiro", obraId],
    queryFn: async () => {
      let query = (supabase as any)
        .from("contas_receber")
        .select("id, descricao, valor_total, data_vencimento, data_recebimento, valor_recebido, link_pagamento, status")
        .order("data_vencimento", { ascending: true });

      if (obraId) {
        query = query.eq("obra_id", obraId);
      } else if (user?.id) {
        const { data: imobCliente, error: clienteError } = await (supabase as any)
          .from("imobiliaria_clientes")
          .select("id")
          .eq("auth_user_id", user.id)
          .maybeSingle();
        if (clienteError) throw clienteError;
        if (!imobCliente) return [];
        query = query.eq("imob_cliente_id", imobCliente.id);
      } else {
        return [];
      }

      const { data, error } = await query;

      if (error) throw error;
      return (data ?? []) as ContaReceberRow[];
    },
    enabled: !!user,
  });

  // Calculate totals usando status resolvido pela data
  const stats = useMemo(() => {
    const list = contasReceber ?? [];
    let totalContratado = 0;
    let pago = 0;
    let atrasado = 0;

    list.forEach((l) => {
      const statusResolvido = resolverStatusPortal(l.status, l.data_vencimento);
      if (statusResolvido === "cancelada") return;

      totalContratado += l.valor_total;

      if (statusResolvido === "recebida") {
        pago += l.valor_recebido ?? l.valor_total;
      } else if (statusResolvido === "atrasada") {
        atrasado += l.valor_total;
      }
    });

    return {
      totalContratado,
      pago,
      atrasado,
      saldoDevedor: totalContratado - pago,
    };
  }, [contasReceber]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-10 bg-white rounded-xl border p-6">
        <h3 className="font-semibold text-destructive">Erro ao carregar dados financeiros</h3>
        <p className="text-sm text-muted-foreground mt-1">
          Não conseguimos obter as informações de faturamento desta obra.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overview stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-white border shadow-sm">
          <CardHeader className="pb-1.5 flex flex-row items-center justify-between">
            <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Contratado</span>
            <TrendingUp className="size-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold font-mono text-slate-800">{fmtBRL(stats.totalContratado)}</div>
            <p className="text-[10px] text-muted-foreground mt-1">Soma das parcelas acordadas</p>
          </CardContent>
        </Card>

        <Card className="bg-white border shadow-sm">
          <CardHeader className="pb-1.5 flex flex-row items-center justify-between">
            <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Pago</span>
            <CheckCircle2 className="size-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold font-mono text-emerald-600">{fmtBRL(stats.pago)}</div>
            <p className="text-[10px] text-muted-foreground mt-1">
              {stats.totalContratado > 0 
                ? `${((stats.pago / stats.totalContratado) * 100).toFixed(0)}% quitado` 
                : "0% quitado"}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white border shadow-sm">
          <CardHeader className="pb-1.5 flex flex-row items-center justify-between">
            <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">A Pagar</span>
            <Clock className="size-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold font-mono text-blue-600">{fmtBRL(stats.saldoDevedor)}</div>
            <p className="text-[10px] text-muted-foreground mt-1">Valor restante em aberto</p>
          </CardContent>
        </Card>
      </div>

      {/* Warning if there are late payments */}
      {stats.atrasado > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-xl flex items-start gap-3">
          <AlertTriangle className="size-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide">Parcelas Vencidas</h4>
            <p className="text-xs mt-0.5 text-red-800/90">
              Você possui <span className="font-bold">{fmtBRL(stats.atrasado)}</span> em parcelas vencidas. Entre em contato com o setor financeiro para regularizar.
            </p>
          </div>
        </div>
      )}

      {/* Installments Table */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">Cronograma de Pagamento</h2>
        <div className="rounded-xl border bg-white overflow-hidden shadow-sm">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-500">Parcela / Descrição</TableHead>
                <TableHead className="text-xs font-bold text-slate-500">Vencimento</TableHead>
                <TableHead className="text-xs font-bold text-slate-500">Pago em</TableHead>
                <TableHead className="text-xs font-bold text-slate-500">Situação</TableHead>
                <TableHead className="text-right text-xs font-bold text-slate-500">Valor</TableHead>
                <TableHead className="text-right text-xs font-bold text-slate-500">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contasReceber && contasReceber.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10 text-muted-foreground text-sm">
                    <DollarSign className="size-8 mx-auto mb-2 opacity-30" />
                    Nenhum lançamento financeiro registrado para esta obra.
                  </TableCell>
                </TableRow>
              ) : (
                contasReceber?.map((l) => {
                  const statusPortal = resolverStatusPortal(l.status, l.data_vencimento);
                  return (
                  <TableRow key={l.id} className="hover:bg-slate-50/50">
                    <TableCell className="font-semibold text-slate-800 text-xs sm:text-sm">{l.descricao}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {format(parseISO(l.data_vencimento), "dd/MM/yyyy")}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {l.data_recebimento ? format(parseISO(l.data_recebimento), "dd/MM/yyyy") : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge className={cn("text-[10px] py-0.5 px-2 border", PORTAL_STATUS_BADGE[statusPortal])}>
                        {PORTAL_STATUS_LABEL[statusPortal]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-xs sm:text-sm text-slate-700">
                      {fmtBRL(l.valor_total)}
                    </TableCell>
                    <TableCell className="text-right">
                      {l.link_pagamento && statusPortal !== "recebida" && (
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => window.open(l.link_pagamento!, "_blank", "noopener,noreferrer")}>
                          Pagar agora <ExternalLink className="size-3" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
