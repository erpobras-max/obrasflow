/* As tabelas e RPCs desta migration ainda não fazem parte do arquivo de tipos gerado. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  FileClock,
  Loader2,
  LogOut,
  MapPin,
  Play,
  Printer,
  RefreshCw,
  Send,
  SkipForward,
  Users,
  Building2,
  HardHat,
  ShieldCheck,
  Check,
  Search,
  CheckSquare,
  Square,
  UserCheck,
  BookOpen,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { eachDayOfInterval, endOfMonth, format, isWeekend, parseISO, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client.custom";
import {
  obterAjustesPontoCpf,
  obterFuncionarioPontoCpf,
  obterRegistrosPontoCpf,
  registrarPontoCpf,
  sairDoPontoCpf,
  solicitarAjustePontoCpf,
  obterObrasPonto,
  obterEquipePonto,
  registrarPontoEquipeCpf,
  registrarPontoEmLoteCpf,
  obterRegistrosEquipeHojeServer,
} from "@/lib/ponto.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { getR2Url } from "@/lib/r2";

export const Route = createFileRoute("/ponto")({ component: PontoPage });
type Marcacao = "entrada" | "saida_almoco" | "retorno_almoco" | "saida";
type Localizacao = { latitude: number; longitude: number; precisao?: number | null };
interface Funcionario {
  id: string;
  nome: string;
  cargo: string;
  matricula: string | null;
  obra_id: string | null;
  carga_horaria_semanal: number;
  foto_url?: string | null;
}
interface RegistroPonto {
  id: string;
  data: string;
  hora_entrada: string | null;
  hora_saida_almoco: string | null;
  hora_retorno_almoco: string | null;
  hora_saida: string | null;
  horas_trabalhadas: number | null;
  tipo_dia: string;
  observacoes: string | null;
  entrada_localizacao?: Localizacao | null;
  saida_almoco_localizacao?: Localizacao | null;
  retorno_almoco_localizacao?: Localizacao | null;
  saida_localizacao?: Localizacao | null;
}
interface SolicitacaoAjuste {
  id: string;
  data: string;
  hora_entrada: string | null;
  hora_saida_almoco: string | null;
  hora_retorno_almoco: string | null;
  hora_saida: string | null;
  motivo: string;
  status: "pendente" | "aprovado" | "rejeitado";
  resposta: string | null;
  created_at: string;
}
const vazio = {
  data: format(new Date(), "yyyy-MM-dd"),
  hora_entrada: "",
  hora_saida_almoco: "",
  hora_retorno_almoco: "",
  hora_saida: "",
  motivo: "",
};
const ajusteMeta = {
  pendente: ["Em análise", "border-amber-200 bg-amber-50 text-amber-800"],
  aprovado: ["Aprovado", "border-emerald-200 bg-emerald-50 text-emerald-800"],
  rejeitado: ["Rejeitado", "border-red-200 bg-red-50 text-red-700"],
} as const;
const hora = (v?: string | null) => (v ? v.slice(0, 5) : "—");
const numero = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function PontoPage() {
  const navigate = useNavigate();
  const { loading, user, perfil, roles } = useAuth();
  const qc = useQueryClient();
  const [agora, setAgora] = useState(new Date());
  const [mes, setMes] = useState(() => format(new Date(), "yyyy-MM"));
  const [ajusteOpen, setAjusteOpen] = useState(false);
  const [ajuste, setAjuste] = useState(vazio);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const [gpsPermissao, setGpsPermissao] = useState<"granted" | "denied" | "prompt" | null>(null);
  useEffect(() => {
    if (!navigator.permissions) { setGpsPermissao("prompt"); return; }
    let result: PermissionStatus | null = null;
    const handler = () => { if (result) setGpsPermissao(result.state as "granted" | "denied" | "prompt"); };
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((r) => {
        result = r;
        setGpsPermissao(r.state as "granted" | "denied" | "prompt");
        r.addEventListener("change", handler);
      })
      .catch(() => setGpsPermissao("prompt"));
    return () => { result?.removeEventListener("change", handler); };
  }, []);
  const { data: funcionario, isLoading: loadingFunc } = useQuery<Funcionario | null>({
    queryKey: ["ponto-funcionario", user?.id ?? "cpf"],
    enabled: !loading,
    queryFn: async () => {
      if (!user) return (await obterFuncionarioPontoCpf()) as Funcionario | null;
      const { data, error } = await (supabase as any)
        .from("funcionarios")
        .select("id,nome,cargo,matricula,obra_id,carga_horaria_semanal,foto_url")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data as Funcionario | null;
    },
  });
  useEffect(() => {
    if (!funcionario?.id) return;
    const key = `obrasflow-funcionario-tutorial:${funcionario.id}`;
    if (window.localStorage.getItem(key) !== "concluido") setTutorialOpen(true);
  }, [funcionario?.id]);
  const concluirTutorial = () => {
    if (funcionario?.id) window.localStorage.setItem(`obrasflow-funcionario-tutorial:${funcionario.id}`, "concluido");
    setTutorialOpen(false);
  };
  useEffect(() => {
    if (loading || loadingFunc) return;
    if (!user && !funcionario) navigate({ to: "/auth", replace: true });
    else if (user && perfil?.ativo === false)
      void supabase.auth.signOut().then(() => navigate({ to: "/auth", replace: true }));
    else if (user && !roles.some((r) => ["funcionario", "admin", "rh", "diretor"].includes(r)))
      navigate({ to: "/dashboard", replace: true });
  }, [loading, loadingFunc, user, funcionario, perfil?.ativo, roles, navigate]);
  const hoje = format(new Date(), "yyyy-MM-dd");
  const [obraSelecionadaId, setObraSelecionadaId] = useState<string>("");

  useEffect(() => {
    if (funcionario?.obra_id && !obraSelecionadaId) {
      setObraSelecionadaId(funcionario.obra_id);
    }
  }, [funcionario?.obra_id, obraSelecionadaId]);

  const isMestreDeObras = Boolean(
    funcionario?.cargo?.toLowerCase().includes("mestre") ||
      funcionario?.cargo?.toLowerCase().includes("encarregado") ||
      roles.some((r) => ["admin", "diretor", "rh"].includes(r)),
  );

  const { data: listaObras = [] } = useQuery<{ id: string; numero: number | string; nome: string }[]>({
    queryKey: ["ponto-obras-ativas"],
    enabled: isMestreDeObras,
    queryFn: async () => {
      try {
        const serverObras = await obterObrasPonto();
        if (serverObras && serverObras.length > 0) return serverObras;
      } catch {
        // Fallback para query direta caso esteja autenticado
      }
      const { data, error } = await (supabase as any)
        .from("obras")
        .select("id, numero, nome")
        .order("nome");
      if (error) return [];
      return data ?? [];
    },
  });

  const [buscaEquipe, setBuscaEquipe] = useState("");
  const [apenasDestaObra, setApenasDestaObra] = useState(false);

  const { data: todosFuncionariosAtivos = [], isLoading: loadingEquipe } = useQuery<
    { id: string; nome: string; cargo: string; matricula: string | null; obra_id: string | null }[]
  >({
    queryKey: ["ponto-equipe-mestre-todos"],
    enabled: isMestreDeObras,
    queryFn: async () => {
      try {
        const serverEquipe = await obterEquipePonto();
        if (serverEquipe && serverEquipe.length > 0) return serverEquipe;
      } catch {
        // Fallback
      }
      const { data, error } = await (supabase as any)
        .from("funcionarios")
        .select("id, nome, cargo, matricula, obra_id")
        .eq("status", "ativo")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  const membrosEquipe = useMemo(() => {
    let lista = todosFuncionariosAtivos;
    if (apenasDestaObra && obraSelecionadaId && obraSelecionadaId !== "todas") {
      lista = lista.filter((f) => f.obra_id === obraSelecionadaId || !f.obra_id);
    }
    if (buscaEquipe.trim()) {
      const b = buscaEquipe.toLowerCase();
      lista = lista.filter(
        (f) =>
          f.nome.toLowerCase().includes(b) ||
          f.cargo?.toLowerCase().includes(b) ||
          f.matricula?.toLowerCase().includes(b),
      );
    }
    return lista;
  }, [todosFuncionariosAtivos, apenasDestaObra, obraSelecionadaId, buscaEquipe]);

  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  useEffect(() => { setSelecionadosIds([]); }, [buscaEquipe, apenasDestaObra, obraSelecionadaId]);

  const { data: registrosEquipeHoje = [], refetch: refetchRegistrosEquipe } = useQuery<
    (RegistroPonto & { funcionario_id: string })[]
  >({
    queryKey: ["ponto-equipe-hoje", hoje],
    enabled: isMestreDeObras,
    queryFn: async () => {
      try {
        const serverRegs = await obterRegistrosEquipeHojeServer({ data: { data: hoje } });
        if (serverRegs && serverRegs.length > 0) return serverRegs as any;
      } catch {
        // Fallback
      }
      const { data, error } = await (supabase as any)
        .from("registros_ponto")
        .select("*")
        .eq("data", hoje);
      if (error) return [];
      return (data ?? []) as any;
    },
  });

  const inicio = `${mes}-01`,
    fim = format(endOfMonth(parseISO(inicio)), "yyyy-MM-dd");
  const { data: registros = [], isLoading: loadingRegistros } = useQuery<RegistroPonto[]>({
    queryKey: ["ponto-registros", funcionario?.id, mes],
    enabled: !!funcionario,
    refetchInterval: mes === format(new Date(), "yyyy-MM") ? 30_000 : false,
    queryFn: async () => {
      if (!user) return (await obterRegistrosPontoCpf({ data: { mes } })) as RegistroPonto[];
      const { data, error } = await (supabase as any)
        .from("registros_ponto")
        .select("*")
        .eq("funcionario_id", funcionario!.id)
        .gte("data", inicio)
        .lte("data", fim)
        .order("data", { ascending: false });
      if (error) throw error;
      return (data ?? []) as RegistroPonto[];
    },
  });
  const { data: ajustes = [] } = useQuery<SolicitacaoAjuste[]>({
    queryKey: ["ponto-ajustes", funcionario?.id],
    enabled: !!funcionario,
    queryFn: async () => {
      if (!user) return (await obterAjustesPontoCpf()) as SolicitacaoAjuste[];
      const { data, error } = await (supabase as any)
        .from("solicitacoes_ajuste_ponto")
        .select("*")
        .eq("funcionario_id", funcionario!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SolicitacaoAjuste[];
    },
  });
  const pontoHoje = registros.find((r) => r.data === hoje) ?? null;
  const resumo = useMemo(() => {
    if (!funcionario) return { dias: 0, horas: 0, previstas: 0, extras: 0, saldo: 0 };
    const limite =
      mes === format(new Date(), "yyyy-MM") ? new Date() : endOfMonth(parseISO(inicio));
    const uteis = eachDayOfInterval({
      start: startOfMonth(parseISO(inicio)),
      end: endOfMonth(parseISO(inicio)),
    }).filter((d) => !isWeekend(d) && d <= limite).length;
    const horas = registros.reduce((s, r) => s + numero(r.horas_trabalhadas), 0),
      previstas = (uteis * funcionario.carga_horaria_semanal) / 5,
      saldo = horas - previstas;
    return {
      dias: registros.filter((r) => numero(r.horas_trabalhadas) > 0).length,
      horas,
      previstas,
      extras: Math.max(0, saldo),
      saldo,
    };
  }, [funcionario, inicio, mes, registros]);

  async function gps(): Promise<Localizacao | null> {
    if (!navigator.geolocation) return null;
    try {
      return await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          (p) =>
            resolve({
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              precisao: p.coords.accuracy,
            }),
          reject,
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
        ),
      );
    } catch {
      toast.info(
        "Marcação realizada sem localização. Libere o GPS nas permissões do navegador para registrá-la.",
      );
      return null;
    }
  }
  const registrar = useMutation({
    mutationFn: async (tipo: Marcacao) => {
      const local = await gps();
      if (!user) {
        await registrarPontoCpf({
          data: {
            tipo,
            latitude: local?.latitude ?? null,
            longitude: local?.longitude ?? null,
            precisao: local?.precisao ?? null,
            dispositivo: {
              navegador: navigator.userAgent,
              plataforma: navigator.platform,
              idioma: navigator.language,
            },
          },
        });
        return;
      }
      const { error } = await (supabase as any).rpc("registrar_ponto_funcionario", {
        p_tipo: tipo,
        p_latitude: local?.latitude ?? null,
        p_longitude: local?.longitude ?? null,
        p_precisao: local?.precisao ?? null,
        p_dispositivo: {
          navegador: navigator.userAgent,
          plataforma: navigator.platform,
          idioma: navigator.language,
        },
        p_obra_id: obraSelecionadaId && obraSelecionadaId !== "todas" ? obraSelecionadaId : funcionario?.obra_id || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Marcação registrada com o horário oficial do servidor.");
      void qc.invalidateQueries({ queryKey: ["ponto-registros"] });
      void qc.invalidateQueries({ queryKey: ["ponto-equipe-hoje"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const registrarMembroEquipe = useMutation({
    mutationFn: async ({ funcionarioId, tipo }: { funcionarioId: string; tipo: Marcacao }) => {
      if (!obraSelecionadaId || obraSelecionadaId === "todas") {
        throw new Error("Selecione a Obra em que a equipe está trabalhando antes de bater o ponto.");
      }
      const local = await gps();
      if (!user) {
        await registrarPontoEquipeCpf({
          data: {
            funcionarioId,
            tipo,
            obraId: obraSelecionadaId,
            latitude: local?.latitude ?? null,
            longitude: local?.longitude ?? null,
            precisao: local?.precisao ?? null,
            dispositivo: {
              navegador: navigator.userAgent,
              plataforma: navigator.platform,
              idioma: navigator.language,
              registrado_por_mestre: true,
            },
          },
        });
        return;
      }
      const { error } = await (supabase as any).rpc("registrar_ponto_equipe", {
        p_funcionario_id: funcionarioId,
        p_tipo: tipo,
        p_obra_id: obraSelecionadaId,
        p_latitude: local?.latitude ?? null,
        p_longitude: local?.longitude ?? null,
        p_precisao: local?.precisao ?? null,
        p_dispositivo: {
          navegador: navigator.userAgent,
          plataforma: navigator.platform,
          idioma: navigator.language,
          registrado_por_mestre: true,
        },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ponto do membro da equipe registrado com sucesso!");
      void qc.invalidateQueries({ queryKey: ["ponto-equipe-hoje"] });
      void qc.invalidateQueries({ queryKey: ["ponto-registros"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const registrarLoteEquipe = useMutation({
    mutationFn: async ({ tipo }: { tipo: Marcacao }) => {
      if (!obraSelecionadaId || obraSelecionadaId === "todas") {
        throw new Error("Selecione a Obra em que a equipe está presente.");
      }
      if (selecionadosIds.length === 0) {
        throw new Error("Selecione ao menos um colaborador na lista.");
      }
      const local = await gps();
      if (!user) {
        return await registrarPontoEmLoteCpf({
          data: {
            funcionarioIds: selecionadosIds,
            tipo,
            obraId: obraSelecionadaId,
            latitude: local?.latitude ?? null,
            longitude: local?.longitude ?? null,
            precisao: local?.precisao ?? null,
            dispositivo: {
              navegador: navigator.userAgent,
              plataforma: navigator.platform,
              idioma: navigator.language,
              registrado_por_mestre: true,
              em_lote: true,
            },
          },
        });
      }
      let sucessos = 0;
      const erros: string[] = [];
      for (const funcId of selecionadosIds) {
        const { error } = await (supabase as any).rpc("registrar_ponto_equipe", {
          p_funcionario_id: funcId,
          p_tipo: tipo,
          p_obra_id: obraSelecionadaId,
          p_latitude: local?.latitude ?? null,
          p_longitude: local?.longitude ?? null,
          p_precisao: local?.precisao ?? null,
          p_dispositivo: {
            navegador: navigator.userAgent,
            plataforma: navigator.platform,
            idioma: navigator.language,
            registrado_por_mestre: true,
            em_lote: true,
          },
        });
        if (error) erros.push(error.message);
        else sucessos++;
      }
      return { ok: true as const, sucessos, erros };
    },
    onSuccess: (res) => {
      if (res?.erros && res.erros.length > 0) {
        toast.warning(`${res.sucessos} pontos registrados. Houve avisos em ${res.erros.length} marcações.`);
      } else {
        toast.success(`Ponto registrado com sucesso para ${res?.sucessos ?? selecionadosIds.length} colaboradores!`);
      }
      setSelecionadosIds([]);
      void qc.invalidateQueries({ queryKey: ["ponto-equipe-hoje"] });
      void qc.invalidateQueries({ queryKey: ["ponto-registros"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const solicitar = useMutation({
    mutationFn: async () => {
      if (!funcionario || ajuste.motivo.trim().length < 5)
        throw new Error("Explique o motivo do ajuste.");
      if (!user) {
        await solicitarAjustePontoCpf({
          data: {
            data: ajuste.data,
            hora_entrada: ajuste.hora_entrada || null,
            hora_saida_almoco: ajuste.hora_saida_almoco || null,
            hora_retorno_almoco: ajuste.hora_retorno_almoco || null,
            hora_saida: ajuste.hora_saida || null,
            motivo: ajuste.motivo.trim(),
          },
        });
        return;
      }
      const atual = registros.find((r) => r.data === ajuste.data);
      const { error } = await (supabase as any).from("solicitacoes_ajuste_ponto").insert({
        funcionario_id: funcionario.id,
        registro_ponto_id: atual?.id ?? null,
        data: ajuste.data,
        hora_entrada: ajuste.hora_entrada || null,
        hora_saida_almoco: ajuste.hora_saida_almoco || null,
        hora_retorno_almoco: ajuste.hora_retorno_almoco || null,
        hora_saida: ajuste.hora_saida || null,
        motivo: ajuste.motivo.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Solicitação enviada ao RH.");
      setAjusteOpen(false);
      setAjuste(vazio);
      void qc.invalidateQueries({ queryKey: ["ponto-ajustes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  function abrirAjuste(r?: RegistroPonto) {
    setAjuste({
      data: r?.data ?? hoje,
      hora_entrada: hora(r?.hora_entrada).replace("—", ""),
      hora_saida_almoco: hora(r?.hora_saida_almoco).replace("—", ""),
      hora_retorno_almoco: hora(r?.hora_retorno_almoco).replace("—", ""),
      hora_saida: hora(r?.hora_saida).replace("—", ""),
      motivo: "",
    });
    setAjusteOpen(true);
  }
  function mudarMes(delta: number) {
    const d = parseISO(`${mes}-01`);
    d.setMonth(d.getMonth() + delta);
    setMes(format(d, "yyyy-MM"));
  }
  async function sair() {
    if (user) await supabase.auth.signOut();
    else await sairDoPontoCpf();
    void qc.removeQueries({ queryKey: ["ponto-funcionario"] });
    void qc.removeQueries({ queryKey: ["ponto-registros"] });
    void qc.removeQueries({ queryKey: ["ponto-ajustes"] });
    navigate({ to: "/auth", search: { area: "employee" }, replace: true });
  }
  if (loading || loadingFunc)
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="size-8 animate-spin" />
      </div>
    );
  if (user && !funcionario)
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md p-6 text-center">
          <AlertCircle className="mx-auto mb-3 size-12 text-destructive" />
          <CardTitle>Colaborador não vinculado</CardTitle>
          <CardDescription className="mt-2">
            Este usuário não está vinculado a uma ficha ativa no RH.
          </CardDescription>
          <Button onClick={sair} variant="outline" className="mt-6 w-full">
            Voltar ao login
          </Button>
        </Card>
      </div>
    );
  const local =
    pontoHoje?.saida_localizacao ||
    pontoHoje?.retorno_almoco_localizacao ||
    pontoHoje?.saida_almoco_localizacao ||
    pontoHoje?.entrada_localizacao;

  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-950 print:bg-white">
      <header className="sticky top-0 z-30 border-b bg-white/95 shadow-sm print:static print:shadow-none">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-slate-950 text-white">
              <Clock className="size-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold md:text-base">Portal do Funcionário</h1>
              <p className="text-xs text-slate-500">
                {funcionario?.nome} · {funcionario?.cargo}
              </p>
            </div>
            {funcionario?.foto_url && <img src={getR2Url(funcionario.foto_url)} alt="Foto do funcionário" className="size-9 rounded-full object-cover border" />}
          </div>
          <Button onClick={sair} variant="ghost" size="sm" className="gap-2 print:hidden">
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </header>
      <Dialog open={tutorialOpen} onOpenChange={(open) => { if (!open) concluirTutorial(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><BookOpen className="size-5 text-amber-600" /> Como usar o ponto</DialogTitle>
            <DialogDescription>Um guia rápido para registrar seu dia corretamente.</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-slate-50 p-5 text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-slate-950 text-white"><span className="text-lg font-bold">{tutorialStep + 1}</span></div>
            <h3 className="font-semibold text-slate-900">{[
              "Entre com seu CPF",
              "Toque no botão da próxima marcação",
              "Confira o resumo e solicite ajustes quando necessário",
            ][tutorialStep]}</h3>
            <p className="mt-2 text-sm text-slate-600">{[
              "Use o CPF cadastrado pelo RH para abrir o portal.",
              "Registre entrada, saída para almoço, retorno e saída final.",
              "Se algum horário estiver incorreto, envie uma solicitação ao RH.",
            ][tutorialStep]}</p>
          </div>
          <DialogFooter className="flex-row justify-between sm:justify-between">
            <Button type="button" variant="ghost" onClick={concluirTutorial}>Pular tutorial</Button>
            {tutorialStep < 2 ? <Button type="button" onClick={() => setTutorialStep((step) => step + 1)}>Próximo <ArrowRight className="ml-2 size-4" /></Button> : <Button type="button" onClick={concluirTutorial}>Começar</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <main className="mx-auto max-w-6xl px-4 py-6 md:py-8">
        {/* Seletor de Obra em Destaque para Mestre de Obras ou se houver obras ativas */}
        {isMestreDeObras && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm md:flex md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-lg bg-amber-600 text-white shadow-sm">
                <HardHat className="size-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-amber-950 md:text-base">
                    Mestre de Obras / Encarregado
                  </h2>
                  <Badge variant="outline" className="border-amber-400 bg-amber-100 text-amber-900 font-semibold">
                    Registro de Equipe
                  </Badge>
                </div>
                <p className="text-xs text-amber-800">
                  Informe a obra em que você e a equipe estão presentes hoje para auditoria de GPS e ponto.
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 md:mt-0">
              <Building2 className="size-4 text-amber-900 shrink-0" />
              <Select value={obraSelecionadaId} onValueChange={setObraSelecionadaId}>
                <SelectTrigger className="w-full min-w-[240px] bg-white border-amber-300">
                  <SelectValue placeholder="Selecione a Obra atual..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as Obras / Base</SelectItem>
                  {listaObras.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      #{o.numero} — {o.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <Tabs defaultValue={isMestreDeObras ? "equipe" : "hoje"} className="space-y-5">
          <TabsList
            className={`grid h-auto w-full ${
              isMestreDeObras ? "grid-cols-4 md:w-[600px]" : "grid-cols-3 md:w-[460px]"
            } bg-white p-1 shadow-sm print:hidden`}
          >
            {isMestreDeObras && (
              <TabsTrigger value="equipe" className="min-h-10 gap-1.5 font-semibold text-amber-900 data-[state=active]:bg-amber-100 data-[state=active]:text-amber-950">
                <Users className="size-4" />
                Equipe da Obra
              </TabsTrigger>
            )}
            <TabsTrigger value="hoje" className="min-h-10">
              Meu Ponto (Hoje)
            </TabsTrigger>
            <TabsTrigger value="espelho" className="min-h-10">
              Espelho mensal
            </TabsTrigger>
            <TabsTrigger value="ajustes" className="min-h-10">
              Ajustes
            </TabsTrigger>
          </TabsList>

          {isMestreDeObras && (
            <TabsContent value="equipe" className="space-y-5">
              <div className="flex flex-col gap-3 rounded-lg border bg-white p-4 sm:flex-row sm:items-center sm:justify-between shadow-sm">
                <div>
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Users className="size-5 text-amber-600" />
                    Bater Ponto da Equipe (Pedreiros, Ajudantes e Mestres)
                  </h3>
                  <p className="text-xs text-slate-500">
                    O mestre registra o ponto dos colaboradores presentes nesta obra com carimbo oficial e GPS.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void refetchRegistrosEquipe();
                    }}
                    className="gap-2"
                  >
                    <RefreshCw className="size-4" /> Atualizar Lista
                  </Button>
                </div>
              </div>

              {(!obraSelecionadaId || obraSelecionadaId === "todas") && (
                <div className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
                  <AlertCircle className="size-5 shrink-0 text-amber-700" />
                  <div className="text-sm">
                    <strong>Atenção:</strong> Por favor, selecione a <b>Obra específica</b> no topo da página antes de registrar o ponto dos membros da equipe.
                  </div>
                </div>
              )}

              <Card className="overflow-hidden">
                <CardHeader className="py-4 px-6 border-b bg-slate-50/50">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">Membros da Equipe no Canteiro</CardTitle>
                      <CardDescription className="text-xs">
                        {membrosEquipe.length} colaborador(es) disponível(is) para bater ponto hoje
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-64">
                        <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <Input
                          placeholder="Buscar por nome, cargo ou matrícula..."
                          value={buscaEquipe}
                          onChange={(e) => setBuscaEquipe(e.target.value)}
                          className="h-8 pl-8 text-xs bg-white"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1.5 bg-white print:hidden"
                        onClick={() => window.print()}
                        title="Imprimir Lista de Presença do Canteiro"
                      >
                        <Printer className="size-3.5" /> Presença
                      </Button>
                      <Badge
                        variant="outline"
                        className={`flex items-center gap-1.5 bg-white text-xs h-8 ${
                          gpsPermissao === "denied"
                            ? "border-red-300 text-red-700"
                            : gpsPermissao === "granted"
                              ? "border-emerald-300 text-emerald-700"
                              : "border-slate-300 text-slate-500"
                        }`}
                      >
                        {gpsPermissao === "denied" ? (
                          <AlertCircle className="size-3.5 text-red-500" />
                        ) : (
                          <ShieldCheck className={`size-3.5 ${gpsPermissao === "granted" ? "text-emerald-600" : "text-slate-400"}`} />
                        )}
                        {gpsPermissao === "denied" ? "GPS Negado" : gpsPermissao === "granted" ? "GPS Ativo" : "GPS Aguardando"}
                      </Badge>
                    </div>
                  </div>

                  {/* Barra de Ações em Lote */}
                  {selecionadosIds.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-100/80 px-3 py-2 text-xs text-amber-950 animate-in fade-in">
                      <div className="flex items-center gap-2 font-medium">
                        <UserCheck className="size-4 text-amber-800" />
                        <span><b>{selecionadosIds.length}</b> colaborador(es) selecionado(s)</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-1.5 text-xs text-amber-900 underline"
                          onClick={() => setSelecionadosIds([])}
                        >
                          Limpar seleção
                        </Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          disabled={registrarLoteEquipe.isPending || !obraSelecionadaId || obraSelecionadaId === "todas"}
                          onClick={() => registrarLoteEquipe.mutate({ tipo: "entrada" })}
                        >
                          <Play className="size-3" />
                          Marcar Entrada em Lote
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white gap-1"
                          disabled={registrarLoteEquipe.isPending || !obraSelecionadaId || obraSelecionadaId === "todas"}
                          onClick={() => registrarLoteEquipe.mutate({ tipo: "saida_almoco" })}
                        >
                          <Coffee className="size-3" />
                          Almoço
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-sky-600 hover:bg-sky-700 text-white gap-1"
                          disabled={registrarLoteEquipe.isPending || !obraSelecionadaId || obraSelecionadaId === "todas"}
                          onClick={() => registrarLoteEquipe.mutate({ tipo: "retorno_almoco" })}
                        >
                          <SkipForward className="size-3" />
                          Retorno
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-slate-800 hover:bg-slate-900 text-white gap-1"
                          disabled={registrarLoteEquipe.isPending || !obraSelecionadaId || obraSelecionadaId === "todas"}
                          onClick={() => registrarLoteEquipe.mutate({ tipo: "saida" })}
                        >
                          <LogOut className="size-3" />
                          Saída
                        </Button>
                      </div>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10 text-center">
                            <button
                              type="button"
                              className="flex size-5 items-center justify-center rounded border border-slate-300 hover:bg-slate-100"
                              onClick={() => {
                                if (selecionadosIds.length === membrosEquipe.length) {
                                  setSelecionadosIds([]);
                                } else {
                                  setSelecionadosIds(membrosEquipe.map((m) => m.id));
                                }
                              }}
                              title="Selecionar todos os colaboradores visíveis"
                            >
                              {selecionadosIds.length > 0 && selecionadosIds.length === membrosEquipe.length ? (
                                <CheckSquare className="size-3.5 text-amber-600" />
                              ) : (
                                <Square className="size-3.5 text-slate-400" />
                              )}
                            </button>
                          </TableHead>
                          <TableHead className="w-[230px]">Colaborador</TableHead>
                          <TableHead>Cargo</TableHead>
                          <TableHead className="text-center">1º Entrada</TableHead>
                          <TableHead className="text-center">Almoço</TableHead>
                          <TableHead className="text-center">Retorno</TableHead>
                          <TableHead className="text-center">Saída</TableHead>
                          <TableHead className="text-center">Ações Rápidas</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {loadingEquipe ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center">
                              <Loader2 className="mx-auto size-5 animate-spin" />
                            </TableCell>
                          </TableRow>
                        ) : membrosEquipe.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center text-slate-500">
                              Nenhum funcionário encontrado para esta obra.
                            </TableCell>
                          </TableRow>
                        ) : (
                          membrosEquipe.map((m) => {
                            const reg = registrosEquipeHoje.find((r) => r.funcionario_id === m.id);
                            const semObra = !obraSelecionadaId || obraSelecionadaId === "todas";

                            const podeEntrada = !reg?.hora_entrada;
                            const podeAlmoco = !!reg?.hora_entrada && !reg?.hora_saida_almoco && !reg?.hora_saida;
                            const podeRetorno = !!reg?.hora_saida_almoco && !reg?.hora_retorno_almoco;
                            const podeSaida = !!reg?.hora_entrada && !reg?.hora_saida && (!reg?.hora_saida_almoco || !!reg?.hora_retorno_almoco);

                            const isSelecionado = selecionadosIds.includes(m.id);

                            return (
                              <TableRow key={m.id} className={isSelecionado ? "bg-amber-50/60" : undefined}>
                                <TableCell className="text-center">
                                  <button
                                    type="button"
                                    className="flex size-5 items-center justify-center rounded border border-slate-300 hover:bg-slate-100"
                                    onClick={() => {
                                      setSelecionadosIds((prev) =>
                                        prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                                      );
                                    }}
                                  >
                                    {isSelecionado ? (
                                      <CheckSquare className="size-3.5 text-amber-600" />
                                    ) : (
                                      <Square className="size-3.5 text-slate-400" />
                                    )}
                                  </button>
                                </TableCell>
                                <TableCell>
                                  <div className="font-semibold text-sm">{m.nome}</div>
                                  <div className="text-xs text-slate-400">
                                    Matrícula: {m.matricula || "—"}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Badge variant="outline" className="text-xs bg-slate-50">
                                    {m.cargo || "Geral"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-center">
                                  {reg?.hora_entrada ? (
                                    <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                      {hora(reg.hora_entrada)}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-center">
                                  {reg?.hora_saida_almoco ? (
                                    <span className="font-mono text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                      {hora(reg.hora_saida_almoco)}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-center">
                                  {reg?.hora_retorno_almoco ? (
                                    <span className="font-mono text-xs font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                                      {hora(reg.hora_retorno_almoco)}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-center">
                                  {reg?.hora_saida ? (
                                    <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border">
                                      {hora(reg.hora_saida)}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    {podeEntrada && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs gap-1 border-emerald-400 hover:bg-emerald-50 text-emerald-800"
                                        disabled={semObra || registrarMembroEquipe.isPending}
                                        onClick={() =>
                                          registrarMembroEquipe.mutate({
                                            funcionarioId: m.id,
                                            tipo: "entrada",
                                          })
                                        }
                                        title="Bater Entrada"
                                      >
                                        <Play className="size-3 text-emerald-600" />
                                        Entrada
                                      </Button>
                                    )}
                                    {podeAlmoco && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs gap-1 border-amber-400 hover:bg-amber-50 text-amber-800"
                                        disabled={semObra || registrarMembroEquipe.isPending}
                                        onClick={() =>
                                          registrarMembroEquipe.mutate({
                                            funcionarioId: m.id,
                                            tipo: "saida_almoco",
                                          })
                                        }
                                        title="Bater Saída para Almoço"
                                      >
                                        <Coffee className="size-3 text-amber-600" />
                                        Almoço
                                      </Button>
                                    )}
                                    {podeRetorno && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs gap-1 border-sky-400 hover:bg-sky-50 text-sky-800"
                                        disabled={semObra || registrarMembroEquipe.isPending}
                                        onClick={() =>
                                          registrarMembroEquipe.mutate({
                                            funcionarioId: m.id,
                                            tipo: "retorno_almoco",
                                          })
                                        }
                                        title="Bater Retorno do Almoço"
                                      >
                                        <SkipForward className="size-3 text-sky-600" />
                                        Retorno
                                      </Button>
                                    )}
                                    {podeSaida && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs gap-1 border-slate-400 hover:bg-slate-100 text-slate-800"
                                        disabled={semObra || registrarMembroEquipe.isPending}
                                        onClick={() =>
                                          registrarMembroEquipe.mutate({
                                            funcionarioId: m.id,
                                            tipo: "saida",
                                          })
                                        }
                                        title="Bater Saída da Obra"
                                      >
                                        <LogOut className="size-3 text-slate-600" />
                                        Saída
                                      </Button>
                                    )}
                                    {!podeEntrada && !podeAlmoco && !podeRetorno && !podeSaida && (
                                      <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-800 border-emerald-300">
                                        <Check className="size-3 mr-1" /> Completo
                                      </Badge>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="hoje" className="space-y-5">
            <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
              <Card>
                <CardContent className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
                  <p className="text-xs font-semibold uppercase tracking-[.16em] text-slate-500">
                    Horário local
                  </p>
                  <h2 className="my-2 text-5xl font-bold tabular-nums tracking-tight">
                    {agora.toLocaleTimeString("pt-BR")}
                  </h2>
                  <p className="text-sm capitalize text-slate-500">
                    {format(agora, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                  </p>
                  <Badge variant="outline" className="mt-4">
                    Marcação usa horário do servidor
                  </Badge>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Registrar marcação</CardTitle>
                  <CardDescription>
                    A sequência é validada automaticamente. O GPS é solicitado no momento da
                    marcação.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(
                    [
                      ["entrada", "Entrada", Play],
                      ["saida_almoco", "Saída almoço", Coffee],
                      ["retorno_almoco", "Retorno", SkipForward],
                      ["saida", "Saída", LogOut],
                    ] as const
                  ).map(([tipo, label, Icon]) => {
                    const valor =
                      tipo === "entrada"
                        ? pontoHoje?.hora_entrada
                        : tipo === "saida_almoco"
                          ? pontoHoje?.hora_saida_almoco
                          : tipo === "retorno_almoco"
                            ? pontoHoje?.hora_retorno_almoco
                            : pontoHoje?.hora_saida;
                    const habilitado =
                      tipo === "entrada"
                        ? !pontoHoje?.hora_entrada
                        : tipo === "saida_almoco"
                          ? !!pontoHoje?.hora_entrada &&
                            !pontoHoje?.hora_saida_almoco &&
                            !pontoHoje?.hora_saida
                          : tipo === "retorno_almoco"
                            ? !!pontoHoje?.hora_saida_almoco && !pontoHoje?.hora_retorno_almoco
                            : !!pontoHoje?.hora_entrada &&
                              !pontoHoje?.hora_saida &&
                              (!pontoHoje?.hora_saida_almoco || !!pontoHoje?.hora_retorno_almoco);
                    return (
                      <Button
                        key={tipo}
                        onClick={() => registrar.mutate(tipo)}
                        disabled={!habilitado || registrar.isPending}
                        variant="outline"
                        className="h-24 flex-col gap-2 bg-white"
                      >
                        {valor ? (
                          <CheckCircle2 className="size-5 text-emerald-600" />
                        ) : (
                          <Icon className="size-5" />
                        )}
                        <span>{label}</span>
                        <span className="text-xs font-normal text-slate-500">{hora(valor)}</span>
                      </Button>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-slate-500">Situação de hoje</p>
                  <p className="mt-2 text-lg font-bold">
                    {pontoHoje?.hora_saida
                      ? "Jornada concluída"
                      : pontoHoje?.hora_entrada
                        ? "Jornada em andamento"
                        : "Entrada pendente"}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-slate-500">Horas computadas</p>
                  <p className="mt-2 text-lg font-bold">
                    {pontoHoje?.horas_trabalhadas != null
                      ? `${numero(pontoHoje.horas_trabalhadas).toFixed(2)}h`
                      : "Aguardando saída"}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold uppercase text-slate-500">Localização</p>
                  {local ? (
                    <a
                      className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:underline"
                      href={`https://www.openstreetmap.org/?mlat=${local.latitude}&mlon=${local.longitude}#map=18/${local.latitude}/${local.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MapPin className="size-4" /> Ver última marcação
                    </a>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">Ainda não capturada</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
          <TabsContent value="espelho" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex items-center gap-2">
                <Button size="icon" variant="outline" onClick={() => mudarMes(-1)}>
                  <ChevronLeft className="size-4" />
                </Button>
                <div className="min-w-40 text-center font-semibold capitalize">
                  {format(parseISO(`${mes}-01`), "MMMM 'de' yyyy", { locale: ptBR })}
                </div>
                <Button size="icon" variant="outline" onClick={() => mudarMes(1)}>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => void qc.invalidateQueries({ queryKey: ["ponto-registros"] })}
                >
                  <RefreshCw className="mr-2 size-4" /> Atualizar
                </Button>
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="mr-2 size-4" /> Imprimir
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[
                ["Dias trabalhados", resumo.dias],
                ["Horas realizadas", `${resumo.horas.toFixed(2)}h`],
                ["Horas previstas", `${resumo.previstas.toFixed(2)}h`],
                ["Horas extras", `${resumo.extras.toFixed(2)}h`],
                ["Saldo", `${resumo.saldo >= 0 ? "+" : ""}${resumo.saldo.toFixed(2)}h`],
              ].map(([l, v]) => (
                <Card key={l}>
                  <CardContent className="p-4">
                    <p className="text-xs font-semibold uppercase text-slate-500">{l}</p>
                    <p className="mt-1 text-xl font-bold">{v}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card className="overflow-hidden">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Entrada</TableHead>
                        <TableHead>Saída almoço</TableHead>
                        <TableHead>Retorno</TableHead>
                        <TableHead>Saída</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="print:hidden" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingRegistros ? (
                        <TableRow>
                          <TableCell colSpan={7} className="py-10 text-center">
                            <Loader2 className="mx-auto size-5 animate-spin" />
                          </TableCell>
                        </TableRow>
                      ) : registros.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="py-10 text-center text-slate-500">
                            Nenhum registro neste mês.
                          </TableCell>
                        </TableRow>
                      ) : (
                        registros.map((r) => (
                          <TableRow key={r.id} className={r.data === hoje ? "bg-sky-50/70 border-l-2 border-l-sky-400" : undefined}>
                            <TableCell className="font-medium">
                              <span className={r.data === hoje ? "text-sky-700 font-bold" : undefined}>
                                {format(parseISO(r.data), "dd/MM/yyyy (EEE)", { locale: ptBR })}
                                {r.data === hoje && <span className="ml-2 rounded-full bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-700">Hoje</span>}
                              </span>
                            </TableCell>
                            <TableCell>{hora(r.hora_entrada)}</TableCell>
                            <TableCell>{hora(r.hora_saida_almoco)}</TableCell>
                            <TableCell>{hora(r.hora_retorno_almoco)}</TableCell>
                            <TableCell>{hora(r.hora_saida)}</TableCell>
                            <TableCell className="text-right font-semibold">
                              {r.horas_trabalhadas == null
                                ? "—"
                                : `${numero(r.horas_trabalhadas).toFixed(2)}h`}
                            </TableCell>
                            <TableCell className="text-right print:hidden">
                              <Button size="sm" variant="ghost" onClick={() => abrirAjuste(r)}>
                                Solicitar ajuste
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="ajustes" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Solicitações ao RH</h2>
                <p className="text-sm text-slate-500">Correções dependem de aprovação.</p>
              </div>
              <Button onClick={() => abrirAjuste()}>
                <Send className="mr-2 size-4" /> Novo ajuste
              </Button>
            </div>
            <div className="space-y-3">
              {ajustes.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-slate-500">
                    <FileClock className="mx-auto mb-3 size-9 opacity-50" />
                    Nenhuma solicitação enviada.
                  </CardContent>
                </Card>
              ) : (
                ajustes.map((a) => (
                  <Card key={a.id}>
                    <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row">
                      <div>
                        <div className="flex items-center gap-2">
                          <strong>{format(parseISO(a.data), "dd/MM/yyyy")}</strong>
                          <Badge variant="outline" className={ajusteMeta[a.status][1]}>
                            {ajusteMeta[a.status][0]}
                          </Badge>
                        </div>
                        <p className="mt-2 text-sm">{a.motivo}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          {hora(a.hora_entrada)} · {hora(a.hora_saida_almoco)} ·{" "}
                          {hora(a.hora_retorno_almoco)} · {hora(a.hora_saida)}
                        </p>
                        {a.resposta && (
                          <p className="mt-2 rounded bg-slate-50 p-2 text-sm">
                            <b>RH:</b> {a.resposta}
                          </p>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">
                        {format(parseISO(a.created_at), "dd/MM HH:mm")}
                      </span>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </main>
      <Dialog open={ajusteOpen} onOpenChange={setAjusteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Solicitar ajuste de ponto</DialogTitle>
            <DialogDescription>
              Informe os horários corretos e o motivo. O RH analisará antes de alterar o espelho.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Data</Label>
              <Input
                type="date"
                value={ajuste.data}
                onChange={(e) => setAjuste((a) => ({ ...a, data: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["hora_entrada", "Entrada"],
                  ["hora_saida_almoco", "Saída almoço"],
                  ["hora_retorno_almoco", "Retorno"],
                  ["hora_saida", "Saída"],
                ] as const
              ).map(([campo, label]) => (
                <div className="space-y-2" key={campo}>
                  <Label>{label}</Label>
                  <Input
                    type="time"
                    value={ajuste[campo]}
                    onChange={(e) => setAjuste((a) => ({ ...a, [campo]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Motivo</Label>
                <span className={`text-xs ${ajuste.motivo.trim().length < 5 ? "text-slate-400" : "text-slate-500"}`}>
                  {ajuste.motivo.trim().length < 5 ? `mín. 5 · ` : ""}{ajuste.motivo.length}/500
                </span>
              </div>
              <Textarea
                value={ajuste.motivo}
                onChange={(e) => setAjuste((a) => ({ ...a, motivo: e.target.value }))}
                placeholder="Explique por que o ajuste é necessário."
                rows={4}
                maxLength={500}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAjusteOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => solicitar.mutate()} disabled={solicitar.isPending}>
              {solicitar.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}Enviar ao RH
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

