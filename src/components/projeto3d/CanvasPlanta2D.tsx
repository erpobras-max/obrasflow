import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useConfirm } from "@/hooks/use-confirm";
import type {
  DadosProjetoBIM,
  Parede,
  Abertura,
  Ponto2D,
  Ambiente,
  Movel,
  TipoMovel,
  ReferenciaPontoCota,
} from "@/types/projeto3d";
import {
  calcularEnquadramentoPlanta,
  calcularOffsetAposArraste,
  calcularOffsetAposZoom,
  snapAoGrid,
  calcularComprimentoParede,
} from "@/lib/projeto3d.utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  MousePointer,
  Square,
  DoorOpen,
  AppWindow,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize,
  Plus,
  HelpCircle,
  FolderUp,
  Download,
  BoxSelect,
  Grid,
  Crosshair,
  SlidersHorizontal,
  Undo2,
  Redo2,
  Ruler,
  FlipHorizontal,
  AlignCenter,
  MoveHorizontal,
  Type,
  Check,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Armchair,
  RotateCw,
  Palette,
  Bed,
  Hand,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Layers3,
  Pencil,
} from "lucide-react";
import { importarDxf, exportarParaDxf } from "@/lib/dxf-parser";
import {
  alinharSelecao,
  calcularCentroSelecao,
  duplicarSelecao,
  selecionarElementosNaJanela,
  transformarSelecao,
  type SelecaoElementoCad,
} from "@/lib/projeto3d-transformacoes";
import {
  CAMADA_CAD_PADRAO_ID,
  aplicarCamadaNaSelecao,
  atualizarCamadaCad,
  criarCamadaCad,
  elementoCadEditavel,
  elementoCadVisivel,
  filtrarSelecaoEditavel,
  listarCamadasCad,
  removerCamadaCad,
  renomearCamadaCad,
} from "@/lib/projeto3d-camadas";
import { calcularCotaLinear, encontrarCotaLinearProxima } from "@/lib/projeto3d-cotas";
import { toast } from "sonner";

export type FerramentaAtiva =
  | "selecionar"
  | "mao"
  | "parede"
  | "porta"
  | "janela"
  | "movel"
  | "apagar"
  | "medir"
  | "texto";

interface SnapInfo {
  x: number;
  y: number;
  tipo: "endpoint" | "midpoint";
  paredeId?: string;
  pontoParede?: "p1" | "p2";
}

function criarReferenciaCota(ponto: Ponto2D, snap: SnapInfo | null): ReferenciaPontoCota {
  return snap?.tipo === "endpoint" && snap.paredeId && snap.pontoParede
    ? {
        tipo: "parede",
        paredeId: snap.paredeId,
        ponto: snap.pontoParede,
        fallback: ponto,
      }
    : { tipo: "livre", ponto };
}

export const CATALOGO_MOVEIS: Record<
  TipoMovel,
  { nome: string; categoria: string; largura: number; comprimento: number; altura: number; icone: string }
> = {
  cama_casal: { nome: "Cama de Casal", categoria: "Quarto", largura: 1.6, comprimento: 2.0, altura: 0.65, icone: "🛏️" },
  cama_solteiro: { nome: "Cama de Solteiro", categoria: "Quarto", largura: 0.9, comprimento: 1.9, altura: 0.65, icone: "🛌" },
  guarda_roupa: { nome: "Guarda-Roupa 3 Portas", categoria: "Quarto", largura: 2.0, comprimento: 0.6, altura: 2.2, icone: "🚪" },
  sofa: { nome: "Sofá 3 Lugares", categoria: "Sala", largura: 2.2, comprimento: 0.9, altura: 0.85, icone: "🛋️" },
  mesa_jantar: { nome: "Mesa de Jantar 6L", categoria: "Sala", largura: 1.6, comprimento: 0.9, altura: 0.75, icone: "🪑" },
  tv_rack: { nome: "Rack com Painel TV", categoria: "Sala", largura: 1.8, comprimento: 0.45, altura: 1.6, icone: "📺" },
  bancada_pia: { nome: "Bancada com Pia", categoria: "Cozinha", largura: 1.8, comprimento: 0.6, altura: 0.9, icone: "🍳" },
  geladeira: { nome: "Geladeira Inox", categoria: "Cozinha", largura: 0.75, comprimento: 0.7, altura: 1.8, icone: "❄️" },
  fogao: { nome: "Fogão 4 Bocas", categoria: "Cozinha", largura: 0.6, comprimento: 0.6, altura: 0.85, icone: "🔥" },
  vaso_sanitario: { nome: "Vaso Sanitário", categoria: "Banheiro", largura: 0.4, comprimento: 0.65, altura: 0.8, icone: "🚽" },
  bancada_banheiro: { nome: "Bancada com Cuba", categoria: "Banheiro", largura: 0.8, comprimento: 0.5, altura: 0.85, icone: "🪞" },
  box_chuveiro: { nome: "Box com Chuveiro", categoria: "Banheiro", largura: 1.0, comprimento: 1.0, altura: 2.0, icone: "🚿" },
};

export const CORES_PINTURA = [
  { nome: "Branco Neve", hex: "#ffffff", border: "#cbd5e1" },
  { nome: "Cinza Moderno", hex: "#94a3b8", border: "#64748b" },
  { nome: "Bege Areia", hex: "#fef3c7", border: "#fde68a" },
  { nome: "Terracota", hex: "#c2410c", border: "#9a3412" },
  { nome: "Verde Sálvia", hex: "#047857", border: "#065f46" },
  { nome: "Azul Petróleo", hex: "#0369a1", border: "#075985" },
  { nome: "Chumbo Grafite", hex: "#334155", border: "#1e293b" },
];

export const PRESETS_PISOS = [
  { nome: "Porcelanato Retificado 84x84 (Polido Claro)", tag: "🏛️ Porcelanato Polido", cor: "#f8fafc" },
  { nome: "Madeira / Piso Laminado (Aconchegante)", tag: "🪵 Madeira Laminada", cor: "#92400e" },
  { nome: "Cimento Queimado (Moderno Industrial)", tag: "🏭 Cimento Queimado", cor: "#475569" },
  { nome: "Cerâmica / Terracota (Rústico)", tag: "🧱 Cerâmica Terracota", cor: "#c2410c" },
  { nome: "Grama / Área Externa (Verde)", tag: "🌿 Grama Verde", cor: "#16a34a" },
];

const PRESETS_TETOS = ["Forro de Gesso com Pintura Branca", "Laje Aparente", "Forro de Madeira"];

interface CanvasPlanta2DProps {
  dados: DadosProjetoBIM;
  onChangeDados: (novosDados: DadosProjetoBIM) => void;
  somenteLeitura?: boolean;
}

export function CanvasPlanta2D({ dados, onChangeDados, somenteLeitura = false }: CanvasPlanta2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { confirm, ConfirmDialog } = useConfirm();

  // Ferramenta ativa
  const [ferramenta, setFerramenta] = useState<FerramentaAtiva>("mao");
  const [elementoSelecionadoId, setElementoSelecionadoId] = useState<string | null>(null);
  const [selecaoMultipla, setSelecaoMultipla] = useState<SelecaoElementoCad[]>([]);
  const [inicioJanelaSelecao, setInicioJanelaSelecao] = useState<Ponto2D | null>(null);
  const [fimJanelaSelecao, setFimJanelaSelecao] = useState<Ponto2D | null>(null);
  const [deslocamentoX, setDeslocamentoX] = useState("0.00");
  const [deslocamentoY, setDeslocamentoY] = useState("0.00");
  const [rotacaoSelecao, setRotacaoSelecao] = useState("90");
  const [camadaAtivaId, setCamadaAtivaId] = useState(CAMADA_CAD_PADRAO_ID);
  const [novoNomeCamada, setNovoNomeCamada] = useState("");
  const adicionarNaSelecaoRef = useRef(false);
  const suprimirProximoClick = useRef(false);

  // Mobília ativa para inserção
  const [tipoMovelAtivo, setTipoMovelAtivo] = useState<TipoMovel>("cama_casal");
  const [modalMobiliaAberto, setModalMobiliaAberto] = useState(false);

  // Hover feedback para interações
  const [elementoHover, setElementoHover] = useState<{
    id: string;
    tipo: "abertura" | "parede" | "ambiente" | "movel";
  } | null>(null);

  // Configurações ativas para novas inserções
  const [espessuraAtiva, setEspessuraAtiva] = useState(0.15);
  const [peDireitoAtivo, setPeDireitoAtivo] = useState(2.8);
  const [larguraPortaAtiva, setLarguraPortaAtiva] = useState(0.8);
  const [larguraJanelaAtiva, setLarguraJanelaAtiva] = useState(1.2);

  // Modo Ortogonal (Ortho Lock como no AutoCAD tecla F8)
  const [modoOrtho, setModoOrtho] = useState(true);

  // Pilhas de Desfazer (Undo) e Refazer (Redo)
  const historicoDesfazer = useRef<DadosProjetoBIM[]>([]);
  const historicoRefazer = useRef<DadosProjetoBIM[]>([]);
  const [podeDesfazer, setPodeDesfazer] = useState(false);
  const [podeRefazer, setPodeRefazer] = useState(false);

  // Ponto de início de uma parede durante a criação contínua (Polyline)
  const [pontoInicial, setPontoInicial] = useState<Ponto2D | null>(null);
  const [pontoCursor, setPontoCursor] = useState<Ponto2D | null>(null);
  const cadeiaParedes = useRef<Ponto2D[]>([]);

  // Snap Inteligente (OSNAP) ativo no cursor
  const [pontoSnapAtivo, setPontoSnapAtivo] = useState<SnapInfo | null>(null);

  // Estado de Arrastar Abertura ou Móvel
  const arrastoAberturaId = useRef<string | null>(null);
  const arrastoMovelId = useRef<string | null>(null);
  const dragOffsetMovel = useRef<Ponto2D>({ x: 0, y: 0 });

  // Ferramenta Medir (Régua CAD)
  const [pontoMedirInicio, setPontoMedirInicio] = useState<{
    ponto: Ponto2D;
    referencia: ReferenciaPontoCota;
  } | null>(null);

  // Modais de Criação Rápida e Edição de Ambientes
  const [modalComodoAberto, setModalComodoAberto] = useState(false);
  const [comodoNome, setComodoNome] = useState("Quarto");
  const [comodoLargura, setComodoLargura] = useState("4.00");
  const [comodoComprimento, setComodoComprimento] = useState("3.50");

  const [modalEditarAmbienteAberto, setModalEditarAmbienteAberto] = useState(false);
  const [ambienteEmEdicao, setAmbienteEmEdicao] = useState<Ambiente | null>(null);

  // Transformação de visualização (Pan & Zoom no Canvas 2D)
  const [zoom, setZoom] = useState(50);
  const [offset, setOffset] = useState<Ponto2D>({ x: 150, y: 150 });
  const isDraggingCanvas = useRef(false);
  const dragStartPos = useRef<Ponto2D>({ x: 0, y: 0 });
  const dragStartOffset = useRef<Ponto2D>({ x: 0, y: 0 });

  const idsSelecaoMultipla = useMemo(
    () => new Set(selecaoMultipla.map((item) => item.id)),
    [selecaoMultipla]
  );
  const camadasCad = useMemo(() => listarCamadasCad(dados), [dados]);
  const camadaAtivaCad = camadasCad.find((camada) => camada.id === camadaAtivaId) ?? camadasCad[0];

  useEffect(() => {
    if (!camadasCad.some((camada) => camada.id === camadaAtivaId)) {
      setCamadaAtivaId(CAMADA_CAD_PADRAO_ID);
    }
  }, [camadaAtivaId, camadasCad]);

  const enquadrarPlanta = useCallback((projeto: Pick<DadosProjetoBIM, "paredes" | "ambientes" | "moveis">) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const larguraCanvas = canvas.parentElement?.clientWidth || 800;
    const alturaCanvas = canvas.parentElement?.clientHeight || 600;
    const enquadramento = calcularEnquadramentoPlanta(projeto, larguraCanvas, alturaCanvas);
    if (!enquadramento) return;

    setZoom(enquadramento.zoom);
    setOffset(enquadramento.offset);
  }, []);

  // Salvar no histórico antes de mutação
  const registrarHistorico = useCallback(() => {
    historicoDesfazer.current.push(JSON.parse(JSON.stringify(dados)));
    if (historicoDesfazer.current.length > 25) {
      historicoDesfazer.current.shift();
    }
    historicoRefazer.current = [];
    setPodeDesfazer(true);
    setPodeRefazer(false);
  }, [dados]);

  // Desfazer (Ctrl+Z)
  const handleDesfazer = useCallback(() => {
    if (historicoDesfazer.current.length === 0) return;
    const estadoAnterior = historicoDesfazer.current.pop()!;
    historicoRefazer.current.push(JSON.parse(JSON.stringify(dados)));
    setPodeDesfazer(historicoDesfazer.current.length > 0);
    setPodeRefazer(true);
    onChangeDados(estadoAnterior);
    setElementoSelecionadoId(null);
    setSelecaoMultipla([]);
    toast.info("Ação desfeita");
  }, [dados, onChangeDados]);

  // Refazer (Ctrl+Y)
  const handleRefazer = useCallback(() => {
    if (historicoRefazer.current.length === 0) return;
    const proximoEstado = historicoRefazer.current.pop()!;
    historicoDesfazer.current.push(JSON.parse(JSON.stringify(dados)));
    setPodeDesfazer(true);
    setPodeRefazer(historicoRefazer.current.length > 0);
    onChangeDados(proximoEstado);
    setElementoSelecionadoId(null);
    setSelecaoMultipla([]);
    toast.info("Ação refeita");
  }, [dados, onChangeDados]);

  // Converter coordenadas de Tela (pixels) para Mundo (metros)
  const screenToWorld = useCallback(
    (screenX: number, screenY: number): Ponto2D => {
      return {
        x: snapAoGrid((screenX - offset.x) / zoom, 0.05),
        y: snapAoGrid((screenY - offset.y) / zoom, 0.05),
      };
    },
    [offset, zoom]
  );

  // Converter coordenadas de Mundo (metros) para Tela (pixels)
  const worldToScreen = useCallback(
    (worldX: number, worldY: number): Ponto2D => {
      return {
        x: worldX * zoom + offset.x,
        y: worldY * zoom + offset.y,
      };
    },
    [offset, zoom]
  );

  // Detecção de Snap Inteligente (OSNAP)
  const detectarSnap = useCallback(
    (posMundo: Ponto2D, raioSnapMundo: number = 0.35): SnapInfo | null => {
      for (const p of dados.paredes) {
        if (!elementoCadVisivel(dados, p)) continue;
        const dist1 = Math.hypot(posMundo.x - p.p1.x, posMundo.y - p.p1.y);
        if (dist1 <= raioSnapMundo) {
          return {
            x: p.p1.x,
            y: p.p1.y,
            tipo: "endpoint",
            paredeId: p.id,
            pontoParede: "p1",
          };
        }
        const dist2 = Math.hypot(posMundo.x - p.p2.x, posMundo.y - p.p2.y);
        if (dist2 <= raioSnapMundo) {
          return {
            x: p.p2.x,
            y: p.p2.y,
            tipo: "endpoint",
            paredeId: p.id,
            pontoParede: "p2",
          };
        }
      }

      for (const p of dados.paredes) {
        if (!elementoCadVisivel(dados, p)) continue;
        const midX = (p.p1.x + p.p2.x) / 2;
        const midY = (p.p1.y + p.p2.y) / 2;
        const distMid = Math.hypot(posMundo.x - midX, posMundo.y - midY);
        if (distMid <= raioSnapMundo * 0.8) {
          return { x: midX, y: midY, tipo: "midpoint", paredeId: p.id };
        }
      }

      return null;
    },
    [dados]
  );

  // Modo Ortogonal (Ortho Lock 90°)
  const aplicarOrtho = useCallback(
    (pos: Ponto2D, posOrigem: Ponto2D | null, desativar = false): Ponto2D => {
      if (!modoOrtho || !posOrigem || desativar) return pos;
      const dx = Math.abs(pos.x - posOrigem.x);
      const dy = Math.abs(pos.y - posOrigem.y);
      return dx >= dy ? { x: pos.x, y: posOrigem.y } : { x: posOrigem.x, y: pos.y };
    },
    [modoOrtho]
  );

  // Encontrar Abertura Mais Próxima
  const encontrarAberturaMaisProxima = useCallback(
    (pos: Ponto2D, tolerancia = 0.55): Abertura | null => {
      let maisProxima: Abertura | null = null;
      let menorDist = tolerancia;

      dados.aberturas.forEach((ab) => {
        const parede = dados.paredes.find((p) => p.id === ab.paredeId);
        if (!parede || !elementoCadEditavel(dados, parede)) return;
        const dx = parede.p2.x - parede.p1.x;
        const dy = parede.p2.y - parede.p1.y;
        const comp = Math.sqrt(dx * dx + dy * dy);
        if (comp === 0) return;
        const t = Math.min(Math.max(ab.distanciaP1 / comp, 0), 1);
        const posX = parede.p1.x + dx * t;
        const posY = parede.p1.y + dy * t;
        const dist = Math.hypot(pos.x - posX, pos.y - posY);
        if (dist < menorDist) {
          menorDist = dist;
          maisProxima = ab;
        }
      });

      return maisProxima;
    },
    [dados]
  );

  // Encontrar Móvel Mais Próximo
  const encontrarMovelMaisProximo = useCallback(
    (pos: Ponto2D): Movel | null => {
      if (!dados.moveis || dados.moveis.length === 0) return null;
      for (const m of dados.moveis) {
        if (!elementoCadEditavel(dados, m)) continue;
        const dx = Math.abs(pos.x - m.x);
        const dy = Math.abs(pos.y - m.y);
        if (dx <= m.largura / 1.8 && dy <= m.comprimento / 1.8) {
          return m;
        }
      }
      return null;
    },
    [dados]
  );

  // Encontrar Parede Mais Próxima
  const encontrarParedeMaisProxima = useCallback(
    (pos: Ponto2D) => {
      let maisProxima: Parede | null = null;
      let menorDist = Infinity;
      let distAoInicio = 0;

      dados.paredes.forEach((p) => {
        if (!elementoCadEditavel(dados, p)) return;
        const dx = p.p2.x - p.p1.x;
        const dy = p.p2.y - p.p1.y;
        const comp = Math.sqrt(dx * dx + dy * dy);
        if (comp === 0) return;

        const t = Math.max(0, Math.min(1, ((pos.x - p.p1.x) * dx + (pos.y - p.p1.y) * dy) / (comp * comp)));
        const projX = p.p1.x + t * dx;
        const projY = p.p1.y + t * dy;
        const dist = Math.hypot(pos.x - projX, pos.y - projY);

        if (dist < menorDist) {
          menorDist = dist;
          maisProxima = p;
          distAoInicio = t * comp;
        }
      });

      return maisProxima
        ? { parede: maisProxima, distanciaPontoReta: menorDist, distanciaAoInicio: distAoInicio }
        : null;
    },
    [dados]
  );

  // Elementos selecionados atualmente
  const aberturaSelecionada = dados.aberturas.find((a) => a.id === elementoSelecionadoId);
  const paredeSelecionada = dados.paredes.find((p) => p.id === elementoSelecionadoId);
  const movelSelecionado = dados.moveis?.find((m) => m.id === elementoSelecionadoId);

  // -------------------------------------------------------------
  // OPERAÇÕES EM ELEMENTOS (Apagar, Deslocar, Girar)
  // -------------------------------------------------------------

  const handleApagarAbertura = useCallback(
    (aberturaId: string) => {
      const ab = dados.aberturas.find((a) => a.id === aberturaId);
      if (!ab) return;
      registrarHistorico();
      onChangeDados({
        ...dados,
        aberturas: dados.aberturas.filter((a) => a.id !== aberturaId),
      });
      if (elementoSelecionadoId === aberturaId) setElementoSelecionadoId(null);
      toast.success(`${ab.tipo === "porta" ? "Porta" : "Janela"} removida com sucesso!`);
    },
    [dados, elementoSelecionadoId, onChangeDados, registrarHistorico]
  );

  const handleApagarMovel = useCallback(
    (movelId: string) => {
      registrarHistorico();
      onChangeDados({
        ...dados,
        moveis: (dados.moveis || []).filter((m) => m.id !== movelId),
      });
      if (elementoSelecionadoId === movelId) setElementoSelecionadoId(null);
      toast.success("Móvel removido!");
    },
    [dados, elementoSelecionadoId, onChangeDados, registrarHistorico]
  );

  const handleGirarMovel = useCallback(
    (movelId: string) => {
      registrarHistorico();
      onChangeDados({
        ...dados,
        moveis: (dados.moveis || []).map((m) =>
          m.id === movelId ? { ...m, rotacao: ((m.rotacao || 0) + 90) % 360 } : m
        ),
      });
      toast.info("Móvel rotacionado em 90°");
    },
    [dados, onChangeDados, registrarHistorico]
  );

  const handleDeslocarAbertura = useCallback(
    (aberturaId: string, deltaMetros: number) => {
      const ab = dados.aberturas.find((a) => a.id === aberturaId);
      if (!ab) return;
      const parede = dados.paredes.find((p) => p.id === ab.paredeId);
      if (!parede) return;

      const comp = calcularComprimentoParede(parede.p1, parede.p2);
      const margem = ab.largura / 2 + 0.05;
      const novaDist = Math.max(margem, Math.min(comp - margem, ab.distanciaP1 + deltaMetros));

      registrarHistorico();
      onChangeDados({
        ...dados,
        aberturas: dados.aberturas.map((a) =>
          a.id === aberturaId ? { ...a, distanciaP1: Number(novaDist.toFixed(2)) } : a
        ),
      });
    },
    [dados, onChangeDados, registrarHistorico]
  );

  const handleCentralizarAbertura = useCallback(
    (aberturaId: string) => {
      const ab = dados.aberturas.find((a) => a.id === aberturaId);
      if (!ab) return;
      const parede = dados.paredes.find((p) => p.id === ab.paredeId);
      if (!parede) return;

      const comp = calcularComprimentoParede(parede.p1, parede.p2);
      registrarHistorico();
      onChangeDados({
        ...dados,
        aberturas: dados.aberturas.map((a) =>
          a.id === aberturaId ? { ...a, distanciaP1: Number((comp / 2).toFixed(2)) } : a
        ),
      });
      toast.info(`${ab.tipo === "porta" ? "Porta" : "Janela"} centralizada no meio da parede!`);
    },
    [dados, onChangeDados, registrarHistorico]
  );

  const handleInverterPorta = useCallback(
    (aberturaId: string) => {
      registrarHistorico();
      onChangeDados({
        ...dados,
        aberturas: dados.aberturas.map((a) =>
          a.id === aberturaId ? { ...a, invertida: !a.invertida } : a
        ),
      });
      toast.info("Sentido de abertura invertido!");
    },
    [dados, onChangeDados, registrarHistorico]
  );

  const handleApagarParede = useCallback(
    (paredeId: string) => {
      registrarHistorico();
      onChangeDados({
        ...dados,
        paredes: dados.paredes.filter((p) => p.id !== paredeId),
        aberturas: dados.aberturas.filter((a) => a.paredeId !== paredeId),
      });
      if (elementoSelecionadoId === paredeId) setElementoSelecionadoId(null);
      toast.success("Parede e suas esquadrias removidas!");
    },
    [dados, elementoSelecionadoId, onChangeDados, registrarHistorico]
  );

  const handleApagarAmbiente = useCallback(
    (ambienteId: string) => {
      registrarHistorico();
      onChangeDados({
        ...dados,
        ambientes: dados.ambientes.filter((ambiente) => ambiente.id !== ambienteId),
      });
      if (elementoSelecionadoId === ambienteId) setElementoSelecionadoId(null);
      toast.success("Cômodo removido definitivamente!");
    },
    [dados, elementoSelecionadoId, onChangeDados, registrarHistorico]
  );

  const limparSelecao = useCallback(() => {
    setElementoSelecionadoId(null);
    setSelecaoMultipla([]);
  }, []);

  const aplicarTransformacaoNaSelecao = useCallback(
    (tipo: "mover" | "rotacionar") => {
      const selecaoEditavel = filtrarSelecaoEditavel(dados, selecaoMultipla);
      if (selecaoEditavel.length === 0) return;
      const dx = Number(deslocamentoX.replace(",", "."));
      const dy = Number(deslocamentoY.replace(",", "."));
      const rotacao = Number(rotacaoSelecao.replace(",", "."));
      if (![dx, dy, rotacao].every(Number.isFinite)) {
        toast.error("Informe valores numéricos válidos.");
        return;
      }

      const centro = calcularCentroSelecao(dados, selecaoEditavel);
      if (!centro) return;
      registrarHistorico();
      onChangeDados(
        transformarSelecao(dados, selecaoEditavel, {
          deslocamento: tipo === "mover" ? { x: dx, y: dy } : undefined,
          rotacaoGraus: tipo === "rotacionar" ? rotacao : undefined,
          centroRotacao: centro,
        })
      );
      toast.success(tipo === "mover" ? "Seleção movida." : `Seleção girada ${rotacao}°.`);
    },
    [dados, deslocamentoX, deslocamentoY, onChangeDados, registrarHistorico, rotacaoSelecao, selecaoMultipla]
  );

  const handleDuplicarSelecao = useCallback(() => {
    const selecaoEditavel = filtrarSelecaoEditavel(dados, selecaoMultipla);
    if (selecaoEditavel.length === 0) return;
    const dx = Number(deslocamentoX.replace(",", "."));
    const dy = Number(deslocamentoY.replace(",", "."));
    if (![dx, dy].every(Number.isFinite)) {
      toast.error("Informe deslocamentos numéricos válidos.");
      return;
    }

    const sufixo = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    registrarHistorico();
    const resultado = duplicarSelecao(
      dados,
      selecaoEditavel,
      { x: dx, y: dy },
      (tipo, originalId) => `${tipo}_${originalId}_${sufixo}`
    );
    onChangeDados(resultado.dados);
    setSelecaoMultipla(resultado.selecao);
    setElementoSelecionadoId(resultado.selecao.length === 1 ? resultado.selecao[0].id : null);
    toast.success(`${resultado.selecao.length} item(ns) duplicado(s).`);
  }, [dados, deslocamentoX, deslocamentoY, onChangeDados, registrarHistorico, selecaoMultipla]);

  const handleAlinharSelecao = useCallback(
    (eixo: "x" | "y", referencia: "min" | "centro" | "max") => {
      const selecaoEditavel = filtrarSelecaoEditavel(dados, selecaoMultipla);
      if (selecaoEditavel.length < 2) return;
      registrarHistorico();
      onChangeDados(alinharSelecao(dados, selecaoEditavel, eixo, referencia));
      toast.success("Seleção alinhada.");
    },
    [dados, onChangeDados, registrarHistorico, selecaoMultipla]
  );

  const handleApagarSelecao = useCallback(() => {
    const selecaoEditavel = filtrarSelecaoEditavel(dados, selecaoMultipla);
    if (selecaoEditavel.length === 0) return;
    const paredes = new Set(selecaoEditavel.filter((item) => item.tipo === "parede").map((item) => item.id));
    const ambientes = new Set(
      selecaoEditavel.filter((item) => item.tipo === "ambiente").map((item) => item.id)
    );
    const moveis = new Set(selecaoEditavel.filter((item) => item.tipo === "movel").map((item) => item.id));

    registrarHistorico();
    onChangeDados({
      ...dados,
      paredes: dados.paredes.filter((parede) => !paredes.has(parede.id)),
      aberturas: dados.aberturas.filter((abertura) => !paredes.has(abertura.paredeId)),
      ambientes: dados.ambientes.filter((ambiente) => !ambientes.has(ambiente.id)),
      moveis: (dados.moveis ?? []).filter((movel) => !moveis.has(movel.id)),
    });
    limparSelecao();
    toast.success("Seleção removida.");
  }, [dados, limparSelecao, onChangeDados, registrarHistorico, selecaoMultipla]);

  const handleCriarCamada = () => {
    const id = `camada_${Date.now()}`;
    const atualizado = criarCamadaCad(dados, id, novoNomeCamada);
    if (atualizado === dados) {
      toast.error("Informe um nome novo para a camada.");
      return;
    }
    registrarHistorico();
    onChangeDados(atualizado);
    setCamadaAtivaId(id);
    setNovoNomeCamada("");
  };

  const handleAplicarCamada = () => {
    if (selecaoMultipla.length === 0) return;
    registrarHistorico();
    onChangeDados(aplicarCamadaNaSelecao(dados, selecaoMultipla, camadaAtivaId));
    limparSelecao();
    toast.success("Camada aplicada à seleção.");
  };

  const handleAlternarCamada = (camadaId: string, campo: "visivel" | "bloqueada", valor: boolean) => {
    registrarHistorico();
    onChangeDados(atualizarCamadaCad(dados, camadaId, { [campo]: valor }));
    limparSelecao();
  };

  const handleRenomearCamada = (camadaId: string, nomeAtual: string) => {
    const nome = window.prompt("Nome da camada", nomeAtual);
    if (nome === null || nome.trim() === nomeAtual) return;
    const atualizado = renomearCamadaCad(dados, camadaId, nome);
    if (atualizado === dados) {
      toast.error("Use um nome não vazio e ainda não utilizado.");
      return;
    }
    registrarHistorico();
    onChangeDados(atualizado);
  };

  const handleRemoverCamada = async (camadaId: string) => {
    const camada = camadasCad.find((item) => item.id === camadaId);
    if (!camada) return;
    if (!await confirm("Excluir camada", `Excluir a camada "${camada.nome}"? Os itens serão movidos para Geral.`)) return;
    registrarHistorico();
    onChangeDados(removerCamadaCad(dados, camadaId));
    if (camadaAtivaId === camadaId) setCamadaAtivaId(CAMADA_CAD_PADRAO_ID);
    limparSelecao();
  };

  // -------------------------------------------------------------
  // ATALHOS DE TECLADO CAD
  // -------------------------------------------------------------
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selecaoMultipla.length > 0) {
          e.preventDefault();
          handleApagarSelecao();
          return;
        }
        if (elementoSelecionadoId) {
          e.preventDefault();
          const ab = dados.aberturas.find((a) => a.id === elementoSelecionadoId);
          if (ab) {
            handleApagarAbertura(ab.id);
            return;
          }
          const mov = dados.moveis?.find((m) => m.id === elementoSelecionadoId);
          if (mov) {
            handleApagarMovel(mov.id);
            return;
          }
          const par = dados.paredes.find((p) => p.id === elementoSelecionadoId);
          if (par) {
            handleApagarParede(par.id);
            return;
          }
          const amb = dados.ambientes.find((a) => a.id === elementoSelecionadoId);
          if (amb) {
            handleApagarAmbiente(amb.id);
            return;
          }
        }
      }

      if (e.key === "Escape") {
        if (pontoInicial) {
          setPontoInicial(null);
          cadeiaParedes.current = [];
          toast.info("Desenho de parede finalizado.");
        } else if (pontoMedirInicio) {
          setPontoMedirInicio(null);
        } else if (elementoSelecionadoId || selecaoMultipla.length > 0) {
          limparSelecao();
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleDesfazer();
      }

      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        e.preventDefault();
        handleRefazer();
      }

      if (e.key === "F8" || e.key.toLowerCase() === "o") {
        e.preventDefault();
        setModoOrtho((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    elementoSelecionadoId,
    dados,
    pontoInicial,
    pontoMedirInicio,
    handleApagarAbertura,
    handleApagarMovel,
    handleApagarParede,
    handleApagarAmbiente,
    handleApagarSelecao,
    handleDesfazer,
    handleRefazer,
    limparSelecao,
    selecaoMultipla,
  ]);

  // -------------------------------------------------------------
  // RENDERIZAÇÃO NO CANVAS 2D
  // -------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.parentElement?.clientWidth || 800;
    const height = canvas.parentElement?.clientHeight || 600;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // 1. Grid Arquitetônico
    const gridSize = zoom;
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = "#e2e8f0";

    const startX = offset.x % gridSize;
    const startY = offset.y % gridSize;

    for (let x = startX; x < width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = startY; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // 2. Ambientes (Pisos com cores estilizadas)
    dados.ambientes.filter((amb) => elementoCadVisivel(dados, amb)).forEach((amb) => {
      if (amb.pontos.length >= 3) {
        const isHover = elementoHover?.id === amb.id && (ferramenta === "texto" || ferramenta === "apagar");
        const isSelected = elementoSelecionadoId === amb.id || idsSelecaoMultipla.has(amb.id);
        const acabamento = (amb.pisoAcabamento || "").toLowerCase();

        let corFundo = amb.pisoCor ? `${amb.pisoCor}99` : "rgba(241, 245, 249, 0.6)";
        if (!amb.pisoCor && (acabamento.includes("madeira") || acabamento.includes("laminado"))) {
          corFundo = "rgba(254, 243, 199, 0.65)"; // Bege amadeirado suave
        } else if (!amb.pisoCor && acabamento.includes("cimento")) {
          corFundo = "rgba(226, 232, 240, 0.7)"; // Cinza cimento
        } else if (!amb.pisoCor && (acabamento.includes("cerâmica") || acabamento.includes("ceramica"))) {
          corFundo = "rgba(255, 237, 213, 0.7)"; // Terracota suave
        } else if (!amb.pisoCor && (acabamento.includes("grama") || acabamento.includes("externo"))) {
          corFundo = "rgba(220, 252, 231, 0.7)"; // Verde grama suave
        }

        ctx.fillStyle = isHover
          ? ferramenta === "apagar"
            ? "rgba(254, 202, 202, 0.85)"
            : "rgba(224, 231, 255, 0.85)"
          : isSelected
          ? "rgba(254, 240, 138, 0.65)"
          : corFundo;
        ctx.beginPath();
        const first = worldToScreen(amb.pontos[0].x, amb.pontos[0].y);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < amb.pontos.length; i++) {
          const pt = worldToScreen(amb.pontos[i].x, amb.pontos[i].y);
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fill();

        const centroX = amb.pontos.reduce((acc, p) => acc + p.x, 0) / amb.pontos.length;
        const centroY = amb.pontos.reduce((acc, p) => acc + p.y, 0) / amb.pontos.length;
        const screenLabel = worldToScreen(centroX, centroY);

        ctx.fillStyle = "#334155";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(amb.nome, screenLabel.x, screenLabel.y - 6);
        ctx.fillStyle = "#64748b";
        ctx.font = "11px sans-serif";
        ctx.fillText(`${amb.area.toFixed(2)} m²`, screenLabel.x, screenLabel.y + 10);
      }
    });

    // 3. Móveis Paramétricos no 2D
    (dados.moveis || []).filter((movel) => elementoCadVisivel(dados, movel)).forEach((movel) => {
      const isSelected = movel.id === elementoSelecionadoId || idsSelecaoMultipla.has(movel.id);
      const isHover = elementoHover?.id === movel.id;
      const isHoverApagar = ferramenta === "apagar" && isHover;
      const pCenter = worldToScreen(movel.x, movel.y);
      const wPx = movel.largura * zoom;
      const lPx = movel.comprimento * zoom;
      const rotRad = ((movel.rotacao || 0) * Math.PI) / 180;

      ctx.save();
      ctx.translate(pCenter.x, pCenter.y);
      ctx.rotate(rotRad);

      if (isSelected || isHover) {
        ctx.fillStyle = isHoverApagar
          ? "rgba(239, 68, 68, 0.25)"
          : isSelected
          ? "rgba(245, 158, 11, 0.2)"
          : "rgba(59, 130, 246, 0.15)";
        ctx.fillRect(-wPx / 2 - 3, -lPx / 2 - 3, wPx + 6, lPx + 6);
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-wPx / 2, -lPx / 2, wPx, lPx);
      ctx.strokeStyle = isHoverApagar ? "#dc2626" : isSelected ? "#f59e0b" : "#475569";
      ctx.lineWidth = isSelected ? 2 : 1.2;
      ctx.strokeRect(-wPx / 2, -lPx / 2, wPx, lPx);

      if (movel.tipo === "cama_casal" || movel.tipo === "cama_solteiro") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-wPx / 2, -lPx / 2, wPx, lPx * 0.15);
        ctx.fillStyle = "#f1f5f9";
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1;
        if (movel.tipo === "cama_casal") {
          ctx.fillRect(-wPx * 0.45, -lPx * 0.32, wPx * 0.4, lPx * 0.2);
          ctx.strokeRect(-wPx * 0.45, -lPx * 0.32, wPx * 0.4, lPx * 0.2);
          ctx.fillRect(wPx * 0.05, -lPx * 0.32, wPx * 0.4, lPx * 0.2);
          ctx.strokeRect(wPx * 0.05, -lPx * 0.32, wPx * 0.4, lPx * 0.2);
        } else {
          ctx.fillRect(-wPx * 0.35, -lPx * 0.32, wPx * 0.7, lPx * 0.2);
          ctx.strokeRect(-wPx * 0.35, -lPx * 0.32, wPx * 0.7, lPx * 0.2);
        }
      } else if (movel.tipo === "sofa") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-wPx / 2, -lPx / 2, wPx, lPx * 0.25);
        ctx.fillRect(-wPx / 2, -lPx / 2, wPx * 0.12, lPx);
        ctx.fillRect(wPx / 2 - wPx * 0.12, -lPx / 2, wPx * 0.12, lPx);
      } else if (movel.tipo === "mesa_jantar") {
        ctx.strokeStyle = "#94a3b8";
        ctx.strokeRect(-wPx * 0.35, -lPx * 0.48, wPx * 0.3, lPx * 0.15);
        ctx.strokeRect(wPx * 0.05, -lPx * 0.48, wPx * 0.3, lPx * 0.15);
        ctx.strokeRect(-wPx * 0.35, lPx * 0.33, wPx * 0.3, lPx * 0.15);
        ctx.strokeRect(wPx * 0.05, lPx * 0.33, wPx * 0.3, lPx * 0.15);
      } else if (movel.tipo === "bancada_pia") {
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(-wPx * 0.25, -lPx * 0.25, wPx * 0.5, lPx * 0.5);
        ctx.strokeStyle = "#94a3b8";
        ctx.strokeRect(-wPx * 0.25, -lPx * 0.25, wPx * 0.5, lPx * 0.5);
      } else if (movel.tipo === "fogao") {
        ctx.fillStyle = "#334155";
        const r = Math.min(wPx, lPx) * 0.12;
        [
          [-wPx * 0.25, -lPx * 0.25],
          [wPx * 0.25, -lPx * 0.25],
          [-wPx * 0.25, lPx * 0.25],
          [wPx * 0.25, lPx * 0.25],
        ].forEach(([bx, by]) => {
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (movel.tipo === "vaso_sanitario") {
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(-wPx / 2, -lPx / 2, wPx, lPx * 0.3);
        ctx.beginPath();
        ctx.ellipse(0, lPx * 0.15, wPx * 0.35, lPx * 0.3, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#f8fafc";
        ctx.fill();
        ctx.stroke();
      } else if (movel.tipo === "bancada_banheiro") {
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(wPx, lPx) * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = "#f8fafc";
        ctx.fill();
        ctx.strokeStyle = "#94a3b8";
        ctx.stroke();
      }

      ctx.fillStyle = isSelected ? "#b45309" : "#64748b";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(movel.nome, 0, lPx / 2 + 10);

      ctx.restore();
    });

    // 4. Paredes
    dados.paredes.filter((parede) => elementoCadVisivel(dados, parede)).forEach((parede) => {
      const isSelected = parede.id === elementoSelecionadoId || idsSelecaoMultipla.has(parede.id);
      const isHoverApagar = ferramenta === "apagar" && elementoHover?.id === parede.id;
      const p1 = worldToScreen(parede.p1.x, parede.p1.y);
      const p2 = worldToScreen(parede.p2.x, parede.p2.y);
      const espessuraPx = Math.max(parede.espessura * zoom, 4);

      ctx.beginPath();
      ctx.lineWidth = espessuraPx;
      ctx.lineCap = "square";
      if (isHoverApagar) {
        ctx.strokeStyle = "#ef4444";
      } else if (isSelected) {
        ctx.strokeStyle = "#f59e0b";
      } else if (parede.cor) {
        ctx.strokeStyle = parede.cor; // Cor da pintura
      } else {
        ctx.strokeStyle = "#334155";
      }
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const comp = calcularComprimentoParede(parede.p1, parede.p2);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      ctx.fillStyle = isSelected ? "#b45309" : "#0284c7";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${comp.toFixed(2)} m`, midX, midY - espessuraPx / 2 - 4);
    });

    // 5. Aberturas (Portas e Janelas)
    dados.aberturas.forEach((ab) => {
      const parede = dados.paredes.find((p) => p.id === ab.paredeId);
      if (!parede || !elementoCadVisivel(dados, parede)) return;

      const comp = calcularComprimentoParede(parede.p1, parede.p2);
      const t = Math.min(Math.max(ab.distanciaP1 / comp, 0), 1);
      const posX = parede.p1.x + (parede.p2.x - parede.p1.x) * t;
      const posY = parede.p1.y + (parede.p2.y - parede.p1.y) * t;
      const pScreen = worldToScreen(posX, posY);

      const isSelected = ab.id === elementoSelecionadoId;
      const isHover = elementoHover?.id === ab.id;
      const isHoverApagar = ferramenta === "apagar" && isHover;
      const tamPx = ab.largura * zoom;

      ctx.save();
      ctx.translate(pScreen.x, pScreen.y);
      const angulo = Math.atan2(parede.p2.y - parede.p1.y, parede.p2.x - parede.p1.x);
      ctx.rotate(angulo);

      if (isSelected || isHover) {
        ctx.fillStyle = isHoverApagar
          ? "rgba(239, 68, 68, 0.3)"
          : isSelected
          ? "rgba(245, 158, 11, 0.25)"
          : "rgba(59, 130, 246, 0.2)";
        ctx.fillRect(-tamPx / 2 - 4, -14, tamPx + 8, 28);
      }

      if (ab.tipo === "porta") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-tamPx / 2, -5, tamPx, 10);
        ctx.strokeStyle = isHoverApagar ? "#dc2626" : isSelected ? "#f59e0b" : "#854d0e";
        ctx.lineWidth = 2;
        ctx.strokeRect(-tamPx / 2, -5, tamPx, 10);

        const flip = ab.invertida ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(-tamPx / 2, 0);
        ctx.lineTo(-tamPx / 2, flip * tamPx);
        ctx.strokeStyle = isHoverApagar ? "#dc2626" : "#b45309";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-tamPx / 2, 0, tamPx, 0, (flip * Math.PI) / 2, ab.invertida);
        ctx.strokeStyle = "rgba(180, 83, 9, 0.4)";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (ab.tipo === "janela") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-tamPx / 2, -5, tamPx, 10);
        ctx.strokeStyle = isHoverApagar ? "#dc2626" : isSelected ? "#f59e0b" : "#0284c7";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-tamPx / 2, -5, tamPx, 10);

        ctx.beginPath();
        ctx.moveTo(-tamPx / 2, 0);
        ctx.lineTo(tamPx / 2, 0);
        ctx.stroke();
      }

      ctx.fillStyle = isHoverApagar ? "#dc2626" : isSelected ? "#b45309" : "#64748b";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${ab.largura.toFixed(2)}m`, 0, -10);

      ctx.restore();
    });

    // 6. Cotas persistentes
    for (const cota of dados.cotas ?? []) {
      if (!elementoCadVisivel(dados, cota)) continue;
      const { inicio, fim, distancia } = calcularCotaLinear(dados, cota);
      const p1 = worldToScreen(inicio.x, inicio.y);
      const p2 = worldToScreen(fim.x, fim.y);

      ctx.save();
      ctx.strokeStyle = "#7c3aed";
      ctx.fillStyle = "#6d28d9";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      for (const ponto of [p1, p2]) {
        ctx.beginPath();
        ctx.arc(ponto.x, ponto.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${distancia.toFixed(2)} m`, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 8);
      ctx.restore();
    }

    // 7. Prévia de Parede Sendo Criada
    if (ferramenta === "parede" && pontoInicial && pontoCursor) {
      const p1 = worldToScreen(pontoInicial.x, pontoInicial.y);
      const p2 = worldToScreen(pontoCursor.x, pontoCursor.y);
      const espessuraPx = espessuraAtiva * zoom;

      ctx.beginPath();
      ctx.lineWidth = espessuraPx;
      ctx.lineCap = "square";
      ctx.strokeStyle = "rgba(59, 130, 246, 0.8)";
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const comp = calcularComprimentoParede(pontoInicial, pontoCursor);
      ctx.fillStyle = "#1d4ed8";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${comp.toFixed(2)} m`, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 12);
    }

    // 8. Ferramenta Régua (Medir)
    if (ferramenta === "medir" && pontoMedirInicio && pontoCursor) {
      const p1 = worldToScreen(pontoMedirInicio.ponto.x, pontoMedirInicio.ponto.y);
      const p2 = worldToScreen(pontoCursor.x, pontoCursor.y);

      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#8b5cf6";
      ctx.lineWidth = 1.5;
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const dist = calcularComprimentoParede(pontoMedirInicio.ponto, pontoCursor);
      ctx.fillStyle = "#7c3aed";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`📏 ${dist.toFixed(2)} m`, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 8);
    }

    // 9. Snap Visual (OSNAP Marker)
    if (pontoSnapAtivo) {
      const pSnapScreen = worldToScreen(pontoSnapAtivo.x, pontoSnapAtivo.y);
      ctx.save();
      if (pontoSnapAtivo.tipo === "endpoint") {
        ctx.strokeStyle = "#10b981";
        ctx.lineWidth = 2;
        ctx.strokeRect(pSnapScreen.x - 6, pSnapScreen.y - 6, 12, 12);
        ctx.fillStyle = "#059669";
        ctx.font = "bold 9px sans-serif";
        ctx.fillText("Extremidade", pSnapScreen.x + 10, pSnapScreen.y - 8);
      } else if (pontoSnapAtivo.tipo === "midpoint") {
        ctx.strokeStyle = "#06b6d4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pSnapScreen.x, pSnapScreen.y - 7);
        ctx.lineTo(pSnapScreen.x + 6, pSnapScreen.y + 5);
        ctx.lineTo(pSnapScreen.x - 6, pSnapScreen.y + 5);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = "#0891b2";
        ctx.font = "bold 9px sans-serif";
        ctx.fillText("Ponto Médio", pSnapScreen.x + 10, pSnapScreen.y - 8);
      }
      ctx.restore();
    }

    // 10. Janela de seleção CAD: azul contém, verde cruza.
    if (inicioJanelaSelecao && fimJanelaSelecao) {
      const inicio = worldToScreen(inicioJanelaSelecao.x, inicioJanelaSelecao.y);
      const fim = worldToScreen(fimJanelaSelecao.x, fimJanelaSelecao.y);
      const cruzar = fimJanelaSelecao.x < inicioJanelaSelecao.x;
      ctx.save();
      ctx.fillStyle = cruzar ? "rgba(16, 185, 129, 0.12)" : "rgba(37, 99, 235, 0.12)";
      ctx.strokeStyle = cruzar ? "#059669" : "#2563eb";
      ctx.lineWidth = 1.5;
      ctx.setLineDash(cruzar ? [6, 4] : []);
      ctx.fillRect(inicio.x, inicio.y, fim.x - inicio.x, fim.y - inicio.y);
      ctx.strokeRect(inicio.x, inicio.y, fim.x - inicio.x, fim.y - inicio.y);
      ctx.restore();
    }
  }, [
    dados,
    offset,
    zoom,
    ferramenta,
    pontoInicial,
    pontoCursor,
    elementoSelecionadoId,
    idsSelecaoMultipla,
    inicioJanelaSelecao,
    fimJanelaSelecao,
    elementoHover,
    pontoSnapAtivo,
    pontoMedirInicio,
    espessuraAtiva,
    worldToScreen,
  ]);

  // -------------------------------------------------------------
  // EVENTOS DE MOUSE NO CANVAS
  // -------------------------------------------------------------

  const selecionarItem = (item: SelecaoElementoCad, adicionar: boolean) => {
    const existe = selecaoMultipla.some(
      (selecionado) => selecionado.tipo === item.tipo && selecionado.id === item.id
    );
    const novaSelecao = adicionar
      ? existe
        ? selecaoMultipla.filter(
            (selecionado) => selecionado.tipo !== item.tipo || selecionado.id !== item.id
          )
        : [...selecaoMultipla, item]
      : [item];
    setSelecaoMultipla(novaSelecao);
    setElementoSelecionadoId(novaSelecao.length === 1 ? novaSelecao[0].id : null);
  };

  const iniciarArrasteVista = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingCanvas.current = true;
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    dragStartOffset.current = offset;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (ferramenta === "mao" || e.button === 1 || (e.shiftKey && ferramenta !== "selecionar")) {
      iniciarArrasteVista(e);
      return;
    }

    if (somenteLeitura) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const worldPos = screenToWorld(screenX, screenY);

    if (ferramenta === "selecionar") {
      const adicionar = e.ctrlKey || e.metaKey || e.shiftKey;
      // 1. Verificar móvel
      const movelAlvo = encontrarMovelMaisProximo(worldPos);
      if (movelAlvo) {
        selecionarItem({ tipo: "movel", id: movelAlvo.id }, adicionar);
        suprimirProximoClick.current = true;
        arrastoMovelId.current = movelAlvo.id;
        dragOffsetMovel.current = { x: worldPos.x - movelAlvo.x, y: worldPos.y - movelAlvo.y };
        return;
      }

      // 2. Verificar abertura
      const abAlvo = encontrarAberturaMaisProxima(worldPos);
      if (abAlvo) {
        setSelecaoMultipla([]);
        setElementoSelecionadoId(abAlvo.id);
        suprimirProximoClick.current = true;
        arrastoAberturaId.current = abAlvo.id;
        return;
      }

      const paredeAlvo = encontrarParedeMaisProxima(worldPos);
      const ambienteAlvo = dados.ambientes.find(
        (amb) => elementoCadEditavel(dados, amb) && pontoDentroPoligono(worldPos, amb.pontos)
      );
      if ((paredeAlvo && paredeAlvo.distanciaPontoReta < 0.35) || ambienteAlvo) return;

      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      adicionarNaSelecaoRef.current = adicionar;
      setInicioJanelaSelecao(worldPos);
      setFimJanelaSelecao(worldPos);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    if (isDraggingCanvas.current) {
      setOffset(
        calcularOffsetAposArraste(dragStartOffset.current, dragStartPos.current, {
          x: e.clientX,
          y: e.clientY,
        })
      );
      return;
    }

    let worldPos = screenToWorld(screenX, screenY);

    if (inicioJanelaSelecao) {
      setFimJanelaSelecao(worldPos);
      return;
    }

    const snap = detectarSnap(worldPos);
    setPontoSnapAtivo(snap);
    if (snap) {
      worldPos = { x: snap.x, y: snap.y };
    }

    // Arrastar móvel
    if (arrastoMovelId.current) {
      const movelId = arrastoMovelId.current;
      const movel = dados.moveis?.find((m) => m.id === movelId);
      if (movel) {
        const novoX = snapAoGrid(worldPos.x - dragOffsetMovel.current.x, 0.05);
        const novoY = snapAoGrid(worldPos.y - dragOffsetMovel.current.y, 0.05);
        onChangeDados({
          ...dados,
          moveis: dados.moveis?.map((m) => (m.id === movelId ? { ...m, x: novoX, y: novoY } : m)),
        });
      }
      return;
    }

    // Arrastar abertura
    if (arrastoAberturaId.current) {
      const ab = dados.aberturas.find((a) => a.id === arrastoAberturaId.current);
      if (ab) {
        const parede = dados.paredes.find((p) => p.id === ab.paredeId);
        if (parede) {
          const dx = parede.p2.x - parede.p1.x;
          const dy = parede.p2.y - parede.p1.y;
          const comp = Math.sqrt(dx * dx + dy * dy);
          if (comp > 0) {
            const t = Math.max(
              0,
              Math.min(1, ((worldPos.x - parede.p1.x) * dx + (worldPos.y - parede.p1.y) * dy) / (comp * comp))
            );
            const margem = ab.largura / 2 + 0.05;
            const novaDist = Math.max(margem, Math.min(comp - margem, t * comp));

            onChangeDados({
              ...dados,
              aberturas: dados.aberturas.map((a) =>
                a.id === ab.id ? { ...a, distanciaP1: Number(novaDist.toFixed(2)) } : a
              ),
            });
          }
        }
      }
      return;
    }

    // Hover
    const movHover = encontrarMovelMaisProximo(worldPos);
    if (movHover) {
      setElementoHover({ id: movHover.id, tipo: "movel" });
    } else {
      const abHover = encontrarAberturaMaisProxima(worldPos);
      if (abHover) {
        setElementoHover({ id: abHover.id, tipo: "abertura" });
      } else {
        const parHover = encontrarParedeMaisProxima(worldPos);
        if (parHover && parHover.distanciaPontoReta < 0.35) {
          setElementoHover({ id: parHover.parede.id, tipo: "parede" });
        } else {
          const ambHover = dados.ambientes.find(
            (amb) => elementoCadEditavel(dados, amb) && pontoDentroPoligono(worldPos, amb.pontos)
          );
          setElementoHover(ambHover ? { id: ambHover.id, tipo: "ambiente" } : null);
        }
      }
    }

    if (ferramenta === "parede" && pontoInicial) {
      worldPos = aplicarOrtho(worldPos, pontoInicial, e.altKey);
    }

    setPontoCursor(worldPos);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingCanvas.current) {
      setOffset(
        calcularOffsetAposArraste(dragStartOffset.current, dragStartPos.current, {
          x: e.clientX,
          y: e.clientY,
        })
      );
    }
    if (inicioJanelaSelecao && e.type !== "pointercancel") {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const fim = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        const distanciaPixels = Math.hypot(
          (fim.x - inicioJanelaSelecao.x) * zoom,
          (fim.y - inicioJanelaSelecao.y) * zoom
        );
        if (distanciaPixels > 3) {
          const encontrados = filtrarSelecaoEditavel(
            dados,
            selecionarElementosNaJanela(
              dados,
              inicioJanelaSelecao,
              fim,
              fim.x >= inicioJanelaSelecao.x ? "conter" : "cruzar"
            )
          );
          const combinados = adicionarNaSelecaoRef.current
            ? [...selecaoMultipla, ...encontrados].filter(
                (item, indice, lista) =>
                  lista.findIndex(
                    (candidato) => candidato.tipo === item.tipo && candidato.id === item.id
                  ) === indice
              )
            : encontrados;
          setSelecaoMultipla(combinados);
          setElementoSelecionadoId(combinados.length === 1 ? combinados[0].id : null);
          suprimirProximoClick.current = true;
        }
      }
    }
    setInicioJanelaSelecao(null);
    setFimJanelaSelecao(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    isDraggingCanvas.current = false;
    arrastoAberturaId.current = null;
    arrastoMovelId.current = null;
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (suprimirProximoClick.current) {
      suprimirProximoClick.current = false;
      return;
    }
    if (somenteLeitura) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    let worldPos = screenToWorld(screenX, screenY);

    if (
      (ferramenta === "movel" || ferramenta === "parede" || ferramenta === "medir") &&
      (!camadaAtivaCad.visivel || camadaAtivaCad.bloqueada)
    ) {
      toast.error("Mostre e desbloqueie o layer ativo antes de desenhar.");
      return;
    }

    if (pontoSnapAtivo) {
      worldPos = { x: pontoSnapAtivo.x, y: pontoSnapAtivo.y };
    }

    // 1. INSERIR MÓVEL
    if (ferramenta === "movel") {
      const configMovel = CATALOGO_MOVEIS[tipoMovelAtivo];
      const novoMovel: Movel = {
        id: `mov_${Date.now()}`,
        tipo: tipoMovelAtivo,
        nome: configMovel.nome,
        x: Number(worldPos.x.toFixed(2)),
        y: Number(worldPos.y.toFixed(2)),
        largura: configMovel.largura,
        comprimento: configMovel.comprimento,
        altura: configMovel.altura,
        rotacao: 0,
        camadaId: camadaAtivaId,
      };

      registrarHistorico();
      onChangeDados({
        ...dados,
        moveis: [...(dados.moveis || []), novoMovel],
      });
      setFerramenta("selecionar");
      setElementoSelecionadoId(novoMovel.id);
      toast.success(`${configMovel.nome} inserido no 2D e 3D!`);
      return;
    }

    // 2. FERRAMENTA PAREDE (Desenho Contínuo)
    if (ferramenta === "parede") {
      if (!pontoInicial) {
        setPontoInicial(worldPos);
        cadeiaParedes.current = [worldPos];
      } else {
        worldPos = aplicarOrtho(worldPos, pontoInicial, e.altKey);
        const comp = calcularComprimentoParede(pontoInicial, worldPos);

        if (comp > 0.2) {
          registrarHistorico();
          const novaParede: Parede = {
            id: `parede_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            p1: pontoInicial,
            p2: worldPos,
            espessura: espessuraAtiva,
            altura: peDireitoAtivo,
            tipo: "alvenaria_vedacao",
            camadaId: camadaAtivaId,
            layer: camadasCad.find((camada) => camada.id === camadaAtivaId)?.nome,
          };

          const primeiroPonto = cadeiaParedes.current[0];
          const distAoInicio = Math.hypot(worldPos.x - primeiroPonto.x, worldPos.y - primeiroPonto.y);

          if (cadeiaParedes.current.length >= 3 && distAoInicio <= 0.3) {
            novaParede.p2 = primeiroPonto;
            const ptsAmbiente = [...cadeiaParedes.current];
            const novoAmbiente: Ambiente = {
              id: `amb_${Date.now()}`,
              nome: `Cômodo ${dados.ambientes.length + 1}`,
              pontos: ptsAmbiente,
              area: Number(calcularAreaPoligono(ptsAmbiente).toFixed(2)),
              perimetro: Number(comp.toFixed(2)),
              pisoAcabamento: "Porcelanato Retificado 84x84 (Polido Claro)",
              tetoAcabamento: "Forro de Gesso",
              paredeAcabamento: "Pintura Acrílica Fosca Lavável",
              camadaId: camadaAtivaId,
            };

            onChangeDados({
              ...dados,
              paredes: [...dados.paredes, novaParede],
              ambientes: [...dados.ambientes, novoAmbiente],
            });

            setPontoInicial(null);
            cadeiaParedes.current = [];
            toast.success("Cômodo fechado e laje gerada com sucesso!");
            return;
          }

          onChangeDados({
            ...dados,
            paredes: [...dados.paredes, novaParede],
          });

          setPontoInicial(worldPos);
          cadeiaParedes.current.push(worldPos);
        }
      }
      return;
    }

    // 3. FERRAMENTAS PORTA E JANELA
    if (ferramenta === "porta" || ferramenta === "janela") {
      const paredeAlvo = encontrarParedeMaisProxima(worldPos);
      if (paredeAlvo && paredeAlvo.distanciaPontoReta < 0.6) {
        registrarHistorico();
        const larg = ferramenta === "porta" ? larguraPortaAtiva : larguraJanelaAtiva;
        const alt = ferramenta === "porta" ? 2.1 : 1.2;
        const peit = ferramenta === "porta" ? 0.0 : larg <= 0.8 ? 1.6 : 1.0;

        const comp = calcularComprimentoParede(paredeAlvo.parede.p1, paredeAlvo.parede.p2);
        const margem = larg / 2 + 0.05;
        const distClamped = Math.max(margem, Math.min(comp - margem, paredeAlvo.distanciaAoInicio));

        const novaAbertura: Abertura = {
          id: `ab_${Date.now()}`,
          paredeId: paredeAlvo.parede.id,
          tipo: ferramenta,
          nome: ferramenta === "porta" ? `P - Porta (${larg.toFixed(2)}m)` : `J - Janela (${larg.toFixed(2)}m)`,
          largura: larg,
          altura: alt,
          peitoril: peit,
          distanciaP1: Number(distClamped.toFixed(2)),
          invertida: false,
        };

        onChangeDados({
          ...dados,
          aberturas: [...dados.aberturas, novaAbertura],
        });

        setFerramenta("selecionar");
        setElementoSelecionadoId(novaAbertura.id);
        toast.success(
          `${ferramenta === "porta" ? "Porta" : "Janela"} inserida! Ela já está visível no 2D e no 3D.`
        );
      } else {
        toast.error("Clique em cima de uma parede para inserir o vão.");
      }
      return;
    }

    // 4. FERRAMENTA SELECIONAR
    if (ferramenta === "selecionar") {
      const adicionar = e.ctrlKey || e.metaKey || e.shiftKey;
      // Prioridade 1: Móvel
      const movelAlvo = encontrarMovelMaisProximo(worldPos);
      if (movelAlvo) {
        selecionarItem({ tipo: "movel", id: movelAlvo.id }, adicionar);
        return;
      }

      // Prioridade 2: Abertura (porta/janela)
      const abAlvo = encontrarAberturaMaisProxima(worldPos);
      if (abAlvo) {
        setSelecaoMultipla([]);
        setElementoSelecionadoId(abAlvo.id);
        return;
      }

      // Prioridade 3: Parede
      const paredeAlvo = encontrarParedeMaisProxima(worldPos);
      if (paredeAlvo && paredeAlvo.distanciaPontoReta < 0.35) {
        selecionarItem({ tipo: "parede", id: paredeAlvo.parede.id }, adicionar);
        return;
      }

      const ambienteAlvo = dados.ambientes.find(
        (amb) => elementoCadEditavel(dados, amb) && pontoDentroPoligono(worldPos, amb.pontos)
      );
      if (ambienteAlvo) {
        selecionarItem({ tipo: "ambiente", id: ambienteAlvo.id }, adicionar);
        return;
      }

      if (!adicionar) limparSelecao();
      return;
    }

    // 5. FERRAMENTA APAGAR
    if (ferramenta === "apagar") {
      const cotaAlvo = encontrarCotaLinearProxima(
        dados,
        (dados.cotas ?? []).filter((cota) => elementoCadEditavel(dados, cota)),
        worldPos,
        0.25
      );
      if (cotaAlvo) {
        registrarHistorico();
        onChangeDados({
          ...dados,
          cotas: (dados.cotas ?? []).filter((cota) => cota.id !== cotaAlvo.id),
        });
        toast.success("Cota removida.");
        return;
      }

      const movelAlvo = encontrarMovelMaisProximo(worldPos);
      if (movelAlvo) {
        handleApagarMovel(movelAlvo.id);
        return;
      }

      const abAlvo = encontrarAberturaMaisProxima(worldPos);
      if (abAlvo) {
        handleApagarAbertura(abAlvo.id);
        return;
      }

      const paredeAlvo = encontrarParedeMaisProxima(worldPos);
      if (paredeAlvo && paredeAlvo.distanciaPontoReta < 0.35) {
        handleApagarParede(paredeAlvo.parede.id);
        return;
      }

      const ambienteAlvo = dados.ambientes.find(
        (amb) => elementoCadEditavel(dados, amb) && pontoDentroPoligono(worldPos, amb.pontos)
      );
      if (ambienteAlvo) {
        handleApagarAmbiente(ambienteAlvo.id);
        return;
      }
      return;
    }

    // 6. FERRAMENTA MEDIR
    if (ferramenta === "medir") {
      if (!pontoMedirInicio) {
        setPontoMedirInicio({
          ponto: worldPos,
          referencia: criarReferenciaCota(worldPos, pontoSnapAtivo),
        });
        toast.info("Clique no segundo ponto para criar a cota");
      } else {
        const dist = calcularComprimentoParede(pontoMedirInicio.ponto, worldPos);
        if (dist < 0.01) {
          toast.error("A cota precisa ter dois pontos diferentes.");
          return;
        }
        registrarHistorico();
        onChangeDados({
          ...dados,
          cotas: [
            ...(dados.cotas ?? []),
            {
              id: `cota_${Date.now()}`,
              inicio: pontoMedirInicio.referencia,
              fim: criarReferenciaCota(worldPos, pontoSnapAtivo),
              camadaId: camadaAtivaId,
            },
          ],
        });
        setPontoMedirInicio(null);
        toast.success(`Cota criada: ${dist.toFixed(2)} metros`);
      }
      return;
    }

    // 7. FERRAMENTA TEXTO / AMBIENTE
    if (ferramenta === "texto") {
      const ambAlvo = dados.ambientes.find(
        (amb) => elementoCadEditavel(dados, amb) && pontoDentroPoligono(worldPos, amb.pontos)
      );
      if (ambAlvo) {
        setAmbienteEmEdicao(ambAlvo);
        setModalEditarAmbienteAberto(true);
      } else {
        toast.info("Clique dentro de um cômodo para editar seu nome e piso.");
      }
      return;
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const focoX = e.clientX - rect.left;
    const focoY = e.clientY - rect.top;
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const novoZoom = Math.min(Math.max(zoom * delta, 2), 180);

    setOffset(calcularOffsetAposZoom(offset, zoom, novoZoom, { x: focoX, y: focoY }));
    setZoom(novoZoom);
  };

  const alterarZoomCentralizado = (fator: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const novoZoom = Math.min(Math.max(zoom * fator, 2), 180);
    setOffset(calcularOffsetAposZoom(offset, zoom, novoZoom, { x: rect.width / 2, y: rect.height / 2 }));
    setZoom(novoZoom);
  };

  // Coordenadas da tela da abertura selecionada para HUD
  let aberturaScreenPos: Ponto2D | null = null;
  if (aberturaSelecionada) {
    const parede = dados.paredes.find((p) => p.id === aberturaSelecionada.paredeId);
    if (parede) {
      const comp = calcularComprimentoParede(parede.p1, parede.p2);
      const t = Math.min(Math.max(aberturaSelecionada.distanciaP1 / comp, 0), 1);
      const posX = parede.p1.x + (parede.p2.x - parede.p1.x) * t;
      const posY = parede.p1.y + (parede.p2.y - parede.p1.y) * t;
      aberturaScreenPos = worldToScreen(posX, posY);
    }
  }

  // Coordenadas da tela do móvel selecionado para HUD
  let movelScreenPos: Ponto2D | null = null;
  if (movelSelecionado) {
    movelScreenPos = worldToScreen(movelSelecionado.x, movelSelecionado.y);
  }

  // Criação instantânea de cômodo paramétrico
  const handleCriarComodoRapido = () => {
    if (!camadaAtivaCad.visivel || camadaAtivaCad.bloqueada) {
      toast.error("Mostre e desbloqueie o layer ativo antes de criar o cômodo.");
      return;
    }
    const larg = parseFloat(comodoLargura) || 4.0;
    const comp = parseFloat(comodoComprimento) || 3.0;

    let startX = 0;
    let startY = 0;
    if (dados.paredes.length > 0) {
      let maxX = -Infinity;
      dados.paredes.forEach((p) => {
        maxX = Math.max(maxX, p.p1.x, p.p2.x);
      });
      startX = maxX + 1.0;
    }

    const espessura = espessuraAtiva;
    const altura = peDireitoAtivo;
    const timestamp = Date.now();
    const nomeCamadaAtiva = camadasCad.find((camada) => camada.id === camadaAtivaId)?.nome;

    const pTL: Ponto2D = { x: startX, y: startY };
    const pTR: Ponto2D = { x: startX + larg, y: startY };
    const pBR: Ponto2D = { x: startX + larg, y: startY + comp };
    const pBL: Ponto2D = { x: startX, y: startY + comp };

    const novasParedes: Parede[] = [
      { id: `parede_${timestamp}_1`, p1: pTL, p2: pTR, espessura, altura, tipo: "alvenaria_vedacao", camadaId: camadaAtivaId, layer: nomeCamadaAtiva },
      { id: `parede_${timestamp}_2`, p1: pTR, p2: pBR, espessura, altura, tipo: "alvenaria_vedacao", camadaId: camadaAtivaId, layer: nomeCamadaAtiva },
      { id: `parede_${timestamp}_3`, p1: pBR, p2: pBL, espessura, altura, tipo: "alvenaria_vedacao", camadaId: camadaAtivaId, layer: nomeCamadaAtiva },
      { id: `parede_${timestamp}_4`, p1: pBL, p2: pTL, espessura, altura, tipo: "alvenaria_vedacao", camadaId: camadaAtivaId, layer: nomeCamadaAtiva },
    ];

    const novoAmbiente: Ambiente = {
      id: `amb_${timestamp}`,
      nome: comodoNome || "Cômodo",
      pontos: [pTL, pTR, pBR, pBL],
      area: Number((larg * comp).toFixed(2)),
      perimetro: Number(((larg + comp) * 2).toFixed(2)),
      pisoAcabamento: "Porcelanato Retificado 84x84 (Polido Claro)",
      tetoAcabamento: "Forro de Gesso",
      paredeAcabamento: "Pintura Acrílica Fosca Lavável",
      camadaId: camadaAtivaId,
    };

    registrarHistorico();
    onChangeDados({
      ...dados,
      paredes: [...dados.paredes, ...novasParedes],
      ambientes: [...dados.ambientes, novoAmbiente],
    });

    toast.success(`Cômodo "${comodoNome}" (${larg}x${comp}m = ${(larg * comp).toFixed(1)}m²) gerado!`);
    setModalComodoAberto(false);
  };

  const handleExportarDxf = () => {
    if (dados.paredes.length === 0) {
      toast.error("Desenhe pelo menos uma parede antes de exportar.");
      return;
    }
    const dxfString = exportarParaDxf({ paredes: dados.paredes });
    const blob = new Blob([dxfString], { type: "application/dxf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `planta_baixa_${Date.now()}.dxf`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Planta exportada para DXF (AutoCAD) com sucesso!");
  };

  return (
    <>
      {ConfirmDialog}
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[500px] bg-white rounded-lg border border-slate-200 overflow-hidden flex select-none"
    >
      {/* ----------------------------------------------------------- */}
      {/* BARRA LATERAL CAD COMPLETA */}
      {/* ----------------------------------------------------------- */}
      {!somenteLeitura && (
        <div className="w-52 bg-slate-50 border-r border-slate-200 p-2 flex flex-col gap-1.5 z-10 shrink-0 overflow-y-auto">
          {/* Desfazer / Refazer */}
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              CADCraft 2D
            </span>
            <div className="flex gap-1">
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={!podeDesfazer}
                onClick={handleDesfazer}
                title="Desfazer (Ctrl+Z)"
                className="h-6 w-6 text-slate-600 disabled:opacity-30"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={!podeRefazer}
                onClick={handleRefazer}
                title="Refazer (Ctrl+Y)"
                className="h-6 w-6 text-slate-600 disabled:opacity-30"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Selecionar / Mover */}
          <Button
            size="sm"
            variant={ferramenta === "selecionar" ? "default" : "ghost"}
            className="justify-start gap-2 h-8 text-xs"
            onClick={() => {
              setFerramenta("selecionar");
              setPontoInicial(null);
            }}
          >
            <MousePointer className="w-3.5 h-3.5" /> Selecionar / Mover itens
          </Button>

          <Button
            size="sm"
            variant={ferramenta === "mao" ? "default" : "ghost"}
            className="justify-start gap-2 h-8 text-xs"
            onClick={() => {
              setFerramenta("mao");
              setPontoInicial(null);
            }}
            title="Arraste a planta com o botão esquerdo do mouse"
          >
            <Hand className="w-3.5 h-3.5" /> Arrastar planta
          </Button>

          {ferramenta === "selecionar" && (
            <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2 space-y-2">
              <div className="flex items-center justify-between text-[10px] text-blue-800">
                <span>Arraste no vazio para selecionar</span>
                <Badge variant="outline" className="h-5 bg-white text-[10px]">
                  {selecaoMultipla.length} item(ns)
                </Badge>
              </div>
              <p className="text-[9px] leading-3 text-slate-500">
                → contém • ← cruza • Ctrl/Shift adiciona
              </p>

              {selecaoMultipla.length > 0 && (
                <div className="space-y-2 border-t border-blue-200 pt-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <Label htmlFor="cad-dx" className="text-[9px] text-slate-600">X (m)</Label>
                      <Input
                        id="cad-dx"
                        inputMode="decimal"
                        value={deslocamentoX}
                        onChange={(e) => setDeslocamentoX(e.target.value)}
                        className="h-7 text-[11px] font-mono bg-white"
                      />
                    </div>
                    <div>
                      <Label htmlFor="cad-dy" className="text-[9px] text-slate-600">Y (m)</Label>
                      <Input
                        id="cad-dy"
                        inputMode="decimal"
                        value={deslocamentoY}
                        onChange={(e) => setDeslocamentoY(e.target.value)}
                        className="h-7 text-[11px] font-mono bg-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px] bg-white"
                      onClick={() => aplicarTransformacaoNaSelecao("mover")}
                    >
                      Mover
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px] bg-white"
                      onClick={handleDuplicarSelecao}
                    >
                      Duplicar
                    </Button>
                  </div>
                  <div className="grid grid-cols-[1fr_auto] gap-1">
                    <Input
                      aria-label="Rotação da seleção em graus"
                      inputMode="decimal"
                      value={rotacaoSelecao}
                      onChange={(e) => setRotacaoSelecao(e.target.value)}
                      className="h-7 text-[11px] font-mono bg-white"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[10px] bg-white gap-1"
                      onClick={() => aplicarTransformacaoNaSelecao("rotacionar")}
                    >
                      <RotateCw className="w-3 h-3" /> Girar
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-1" aria-label="Alinhamento horizontal">
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("x", "min")} title="Alinhar à esquerda">
                      ← Esq.
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("x", "centro")} title="Centralizar horizontalmente">
                      ↔ Centro
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("x", "max")} title="Alinhar à direita">
                      Dir. →
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-1" aria-label="Alinhamento vertical">
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("y", "min")} title="Alinhar ao topo">
                      ↑ Topo
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("y", "centro")} title="Centralizar verticalmente">
                      ↕ Meio
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 bg-white text-[10px]" onClick={() => handleAlinharSelecao("y", "max")} title="Alinhar à base">
                      Base ↓
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="w-full h-7 text-[10px]"
                    onClick={handleApagarSelecao}
                  >
                    <Trash2 className="w-3 h-3 mr-1" /> Apagar seleção
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="rounded-md border border-slate-200 bg-white p-2 space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700">
              <Layers3 className="h-3.5 w-3.5 text-indigo-600" /> Layers CAD
            </div>
            <select
              aria-label="Layer CAD ativo"
              value={camadaAtivaId}
              onChange={(e) => setCamadaAtivaId(e.target.value)}
              className="h-7 w-full rounded border border-slate-200 bg-white px-2 text-[10px]"
            >
              {camadasCad.map((camada) => (
                <option key={camada.id} value={camada.id}>
                  {camada.nome}{camada.bloqueada ? " (bloqueado)" : ""}
                </option>
              ))}
            </select>
            {selecaoMultipla.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 w-full text-[10px]"
                onClick={handleAplicarCamada}
              >
                Aplicar à seleção ({selecaoMultipla.length})
              </Button>
            )}
            <div className="space-y-1">
              {camadasCad.map((camada) => (
                <div key={camada.id} className="flex items-center gap-1 rounded bg-slate-50 px-1 py-0.5">
                  <span className="min-w-0 flex-1 truncate text-[10px]" title={camada.nome}>
                    {camada.nome}
                  </span>
                  <button
                    type="button"
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                    onClick={() => handleAlternarCamada(camada.id, "visivel", !camada.visivel)}
                    aria-label={`${camada.visivel ? "Ocultar" : "Mostrar"} camada ${camada.nome}`}
                  >
                    {camada.visivel ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                    onClick={() => handleAlternarCamada(camada.id, "bloqueada", !camada.bloqueada)}
                    aria-label={`${camada.bloqueada ? "Desbloquear" : "Bloquear"} camada ${camada.nome}`}
                  >
                    {camada.bloqueada ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                    onClick={() => handleRenomearCamada(camada.id, camada.nome)}
                    aria-label={`Renomear camada ${camada.nome}`}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={camada.id === CAMADA_CAD_PADRAO_ID}
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-red-600 disabled:opacity-25"
                    onClick={() => handleRemoverCamada(camada.id)}
                    aria-label={`Excluir camada ${camada.nome}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-1">
              <Input
                aria-label="Nome da nova camada"
                value={novoNomeCamada}
                onChange={(e) => setNovoNomeCamada(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCriarCamada();
                }}
                placeholder="Nova camada"
                className="h-7 min-w-0 text-[10px]"
              />
              <Button
                size="icon"
                variant="outline"
                className="h-7 w-7 shrink-0"
                onClick={handleCriarCamada}
                aria-label="Criar camada"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Novo Cômodo */}
          <Button
            size="sm"
            variant="outline"
            className="justify-start gap-2 h-8 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200"
            onClick={() => setModalComodoAberto(true)}
            title="Criar um cômodo retangular com 4 paredes e piso em 1 clique"
          >
            <BoxSelect className="w-3.5 h-3.5 text-emerald-600" /> + Novo Cômodo
          </Button>

          {/* Parede Contínua */}
          <div className="space-y-1">
            <Button
              size="sm"
              variant={ferramenta === "parede" ? "default" : "ghost"}
              className="justify-start gap-2 h-8 w-full text-xs text-slate-800"
              onClick={() => {
                setFerramenta("parede");
                setPontoInicial(null);
              }}
            >
              <Square className="w-3.5 h-3.5 text-blue-600" /> Parede ({(espessuraAtiva * 100).toFixed(0)}cm)
            </Button>
            {ferramenta === "parede" && (
              <div className="bg-blue-50/80 p-1.5 rounded border border-blue-200 space-y-1 animate-in fade-in duration-150">
                <span className="text-[10px] font-semibold text-blue-800 block">Espessura:</span>
                <div className="grid grid-cols-3 gap-1">
                  {[0.1, 0.15, 0.2].map((esp) => (
                    <Button
                      key={esp}
                      type="button"
                      size="icon-xs"
                      variant={espessuraAtiva === esp ? "default" : "outline"}
                      className="text-[10px] h-6 w-full font-mono"
                      onClick={() => setEspessuraAtiva(esp)}
                    >
                      {Math.round(esp * 100)}cm
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Porta */}
          <div className="space-y-1">
            <Button
              size="sm"
              variant={ferramenta === "porta" ? "default" : "ghost"}
              className="justify-start gap-2 h-8 w-full text-xs text-slate-800"
              onClick={() => {
                setFerramenta("porta");
                setPontoInicial(null);
              }}
            >
              <DoorOpen className="w-3.5 h-3.5 text-amber-700" /> Porta ({larguraPortaAtiva.toFixed(2)}m)
            </Button>
            {ferramenta === "porta" && (
              <div className="bg-amber-50/80 p-1.5 rounded border border-amber-200 space-y-1 animate-in fade-in duration-150">
                <span className="text-[10px] font-semibold text-amber-800 block">Largura da Porta:</span>
                <div className="grid grid-cols-3 gap-1">
                  {[0.6, 0.7, 0.8, 0.9, 1.0].map((larg) => (
                    <Button
                      key={larg}
                      type="button"
                      size="icon-xs"
                      variant={larguraPortaAtiva === larg ? "default" : "outline"}
                      className="text-[10px] h-6 w-full font-mono"
                      onClick={() => setLarguraPortaAtiva(larg)}
                    >
                      {larg.toFixed(2)}m
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Janela */}
          <div className="space-y-1">
            <Button
              size="sm"
              variant={ferramenta === "janela" ? "default" : "ghost"}
              className="justify-start gap-2 h-8 w-full text-xs text-slate-800"
              onClick={() => {
                setFerramenta("janela");
                setPontoInicial(null);
              }}
            >
              <AppWindow className="w-3.5 h-3.5 text-sky-600" /> Janela ({larguraJanelaAtiva.toFixed(2)}m)
            </Button>
            {ferramenta === "janela" && (
              <div className="bg-sky-50/80 p-1.5 rounded border border-sky-200 space-y-1 animate-in fade-in duration-150">
                <span className="text-[10px] font-semibold text-sky-800 block">Largura da Janela:</span>
                <div className="grid grid-cols-2 gap-1">
                  {[0.6, 1.0, 1.2, 1.5, 2.0].map((larg) => (
                    <Button
                      key={larg}
                      type="button"
                      size="icon-xs"
                      variant={larguraJanelaAtiva === larg ? "default" : "outline"}
                      className="text-[10px] h-6 w-full font-mono"
                      onClick={() => setLarguraJanelaAtiva(larg)}
                    >
                      {larg.toFixed(2)}m
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* + Mobília (Biblioteca de Móveis) */}
          <Button
            size="sm"
            variant={ferramenta === "movel" ? "default" : "outline"}
            className="justify-start gap-2 h-8 text-xs text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300"
            onClick={() => setModalMobiliaAberto(true)}
            title="Escolher e inserir móveis 2D e 3D nos ambientes"
          >
            <Armchair className="w-3.5 h-3.5 text-amber-600" /> + Mobília / Móveis
          </Button>

          {/* Medir Distância */}
          <Button
            size="sm"
            variant={ferramenta === "medir" ? "default" : "ghost"}
            className="justify-start gap-2 h-8 text-xs text-purple-700 hover:text-purple-800"
            onClick={() => {
              setFerramenta("medir");
              setPontoMedirInicio(null);
            }}
          >
            <Ruler className="w-3.5 h-3.5 text-purple-600" /> Medir Distância
          </Button>

          {/* Nomear Cômodos & Pisos */}
          <Button
            size="sm"
            variant={ferramenta === "texto" ? "default" : "ghost"}
            className="justify-start gap-2 h-8 text-xs text-indigo-700 hover:text-indigo-800"
            onClick={() => {
              setFerramenta("texto");
              toast.info("Clique dentro de qualquer ambiente para editar nome e piso.");
            }}
          >
            <Type className="w-3.5 h-3.5 text-indigo-600" /> Nomear & Pisos
          </Button>

          {/* Apagar */}
          <Button
            size="sm"
            variant={ferramenta === "apagar" ? "destructive" : "ghost"}
            className="justify-start gap-2 h-8 text-xs text-red-600 hover:text-red-700"
            onClick={() => {
              setFerramenta("apagar");
              setPontoInicial(null);
              toast.info("Clique na porta, janela, móvel ou parede para apagar.");
            }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Borracha / Apagar
          </Button>

          <div className="h-px bg-slate-200 my-0.5" />

          {/* Modo Ortho 90° */}
          <Button
            size="sm"
            variant={modoOrtho ? "secondary" : "outline"}
            className={`justify-start gap-2 h-7 text-xs font-mono ${
              modoOrtho ? "bg-blue-100 text-blue-800 border-blue-300 font-semibold" : "text-slate-500"
            }`}
            onClick={() => setModoOrtho((prev) => !prev)}
            title="Trava em 90° (Tecla F8 ou 'O')"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Ortho 90°: {modoOrtho ? "ON" : "OFF"}
          </Button>

          {/* Importar / Exportar DXF */}
          <div className="grid grid-cols-2 gap-1 pt-0.5">
            <label className="cursor-pointer">
              <input
                type="file"
                accept=".dxf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = (event) => {
                    try {
                      const text = event.target?.result as string;
                      const { paredes: novasParedes, resumo } = importarDxf(text, espessuraAtiva, peDireitoAtivo);
                      if (novasParedes.length > 0) {
                        const paredesAtualizadas = [...dados.paredes, ...novasParedes];
                        registrarHistorico();
                        onChangeDados({
                          ...dados,
                          paredes: paredesAtualizadas,
                        });
                        requestAnimationFrame(() => enquadrarPlanta({ ...dados, paredes: paredesAtualizadas }));
                        toast.success(
                          `${novasParedes.length} segmentos importados de ${resumo.entidadesConvertidas} entidades ` +
                          `(${resumo.layers.length} layers; unidade: ${resumo.unidade}).`
                        );
                        if (resumo.entidadesIgnoradas > 0) {
                          toast.info(`${resumo.entidadesIgnoradas} entidades não suportadas ou vazias foram ignoradas.`);
                        }
                      } else {
                        toast.error("Nenhuma linha compatível encontrada no DXF.");
                      }
                    } catch (err: any) {
                      toast.error(`Erro: ${err.message}`);
                    }
                  };
                  reader.readAsText(file);
                  e.target.value = "";
                }}
              />
              <div className="flex items-center justify-center gap-1 h-7 text-[10px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded transition-colors shadow-2xs">
                <FolderUp className="w-3 h-3 text-emerald-600" />
                <span>Importar</span>
              </div>
            </label>

            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px] text-slate-700 bg-white hover:bg-slate-100 px-1 gap-1"
              onClick={handleExportarDxf}
              title="Exportar DXF para AutoCAD"
            >
              <Download className="w-3 h-3 text-blue-600" />
              <span>Exportar</span>
            </Button>
          </div>

          {/* ----------------------------------------------------------- */}
          {/* PAINEL LATERAL: MÓVEL SELECIONADO */}
          {/* ----------------------------------------------------------- */}
          {movelSelecionado && (
            <div className="mt-2 p-2.5 bg-amber-50/80 border border-amber-300 rounded-md shadow-xs text-xs space-y-2 animate-in fade-in duration-150">
              <div className="font-semibold text-slate-900 flex items-center justify-between border-b border-amber-200 pb-1.5">
                <span className="flex items-center gap-1">
                  <Armchair className="w-3.5 h-3.5 text-amber-600" /> {movelSelecionado.nome}
                </span>
                <Button
                  size="icon-xs"
                  variant="destructive"
                  className="h-5 w-5"
                  onClick={() => handleApagarMovel(movelSelecionado.id)}
                  title="Apagar móvel (Delete)"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>

              <div className="text-[11px] text-slate-600">
                Dimensões: <strong>{movelSelecionado.largura}m x {movelSelecionado.comprimento}m</strong>
              </div>

              {/* Botão de Rotacionar */}
              <Button
                size="sm"
                variant="outline"
                className="w-full h-7 text-xs bg-white text-slate-700 gap-1.5 font-medium"
                onClick={() => handleGirarMovel(movelSelecionado.id)}
              >
                <RotateCw className="w-3.5 h-3.5 text-amber-600" /> Girar 90° (Atual: {movelSelecionado.rotacao || 0}°)
              </Button>

              <Button
                size="sm"
                variant="destructive"
                className="w-full h-7 text-xs font-semibold gap-1.5"
                onClick={() => handleApagarMovel(movelSelecionado.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Excluir Este Móvel
              </Button>
            </div>
          )}

          {/* ----------------------------------------------------------- */}
          {/* PAINEL LATERAL: ABERTURA SELECIONADA */}
          {/* ----------------------------------------------------------- */}
          {aberturaSelecionada && !movelSelecionado && (
            <div className="mt-2 p-2.5 bg-amber-50/70 border border-amber-200 rounded-md shadow-xs text-xs space-y-2 animate-in fade-in duration-150">
              <div className="font-semibold text-slate-900 flex items-center justify-between border-b border-amber-200 pb-1.5">
                <span className="flex items-center gap-1 capitalize">
                  {aberturaSelecionada.tipo === "porta" ? (
                    <DoorOpen className="w-3.5 h-3.5 text-amber-600" />
                  ) : (
                    <AppWindow className="w-3.5 h-3.5 text-sky-600" />
                  )}
                  {aberturaSelecionada.tipo} ({aberturaSelecionada.largura.toFixed(2)}m)
                </span>
                <Button
                  size="icon-xs"
                  variant="destructive"
                  className="h-5 w-5"
                  onClick={() => handleApagarAbertura(aberturaSelecionada.id)}
                  title="Apagar este vão (Delete)"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>

              {/* Mover ao Longo da Parede */}
              <div>
                <span className="text-slate-600 block text-[10px] font-medium mb-1">
                  Mover ao Longo da Parede:
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    className="h-6 w-7 bg-white"
                    onClick={() => handleDeslocarAbertura(aberturaSelecionada.id, -0.1)}
                    title="Deslocar 10cm para a esquerda"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    className="h-6 flex-1 text-[10px] bg-white gap-1 font-normal"
                    onClick={() => handleCentralizarAbertura(aberturaSelecionada.id)}
                    title="Centralizar no vão"
                  >
                    <AlignCenter className="w-3 h-3 text-amber-600" /> Centralizar
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    className="h-6 w-7 bg-white"
                    onClick={() => handleDeslocarAbertura(aberturaSelecionada.id, 0.1)}
                    title="Deslocar 10cm para a direita"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {aberturaSelecionada.tipo === "porta" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-7 text-[10px] bg-white text-slate-700 gap-1.5"
                  onClick={() => handleInverterPorta(aberturaSelecionada.id)}
                >
                  <FlipHorizontal className="w-3 h-3 text-amber-600" /> Inverter Lado da Folha
                </Button>
              )}

              <Button
                size="sm"
                variant="destructive"
                className="w-full h-7 text-xs font-semibold gap-1.5"
                onClick={() => handleApagarAbertura(aberturaSelecionada.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Apagar Apenas Este Vão
              </Button>
            </div>
          )}

          {/* ----------------------------------------------------------- */}
          {/* PAINEL LATERAL: PAREDE SELECIONADA & PINTURA */}
          {/* ----------------------------------------------------------- */}
          {paredeSelecionada && !aberturaSelecionada && !movelSelecionado && (
            <div className="mt-2 p-2.5 bg-blue-50/70 border border-blue-200 rounded-md shadow-xs text-xs space-y-2 animate-in fade-in duration-150">
              <div className="font-semibold text-slate-900 flex items-center justify-between border-b border-blue-200 pb-1.5">
                <span className="flex items-center gap-1">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" /> Parede Selecionada
                </span>
                <Button
                  size="icon-xs"
                  variant="destructive"
                  className="h-5 w-5"
                  onClick={() => handleApagarParede(paredeSelecionada.id)}
                  title="Apagar parede (Delete)"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>

              <div>
                <span className="text-slate-500 block text-[10px]">Comprimento:</span>
                <span className="font-bold text-slate-800 text-sm font-mono">
                  {calcularComprimentoParede(paredeSelecionada.p1, paredeSelecionada.p2).toFixed(2)} m
                </span>
              </div>

              {/* Pintura da Parede (Cores 3D) */}
              <div>
                <span className="text-slate-600 block text-[10px] font-semibold mb-1 flex items-center gap-1">
                  <Palette className="w-3 h-3 text-blue-600" /> Cor da Pintura (3D):
                </span>
                <div className="flex flex-wrap gap-1">
                  {CORES_PINTURA.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      className={`w-5 h-5 rounded-full border shadow-2xs transition-transform hover:scale-110 ${
                        paredeSelecionada.cor === c.hex ? "ring-2 ring-blue-600 scale-110" : ""
                      }`}
                      style={{ backgroundColor: c.hex, borderColor: c.border }}
                      title={c.nome}
                      onClick={() => {
                        registrarHistorico();
                        onChangeDados({
                          ...dados,
                          paredes: dados.paredes.map((p) =>
                            p.id === paredeSelecionada.id ? { ...p, cor: c.hex, acabamento: c.nome } : p
                          ),
                        });
                        toast.success(`Cor "${c.nome}" aplicada à parede!`);
                      }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-[44px_1fr] gap-1.5 mt-1.5">
                  <Input
                    type="color"
                    value={paredeSelecionada.cor || "#ededed"}
                    onChange={(e) => {
                      registrarHistorico();
                      onChangeDados({
                        ...dados,
                        paredes: dados.paredes.map((p) =>
                          p.id === paredeSelecionada.id ? { ...p, cor: e.target.value } : p
                        ),
                      });
                    }}
                    className="h-8 p-1"
                    aria-label="Cor personalizada da parede"
                  />
                  <Input
                    key={paredeSelecionada.id}
                    defaultValue={paredeSelecionada.acabamento || "Pintura acrílica"}
                    onBlur={(e) => {
                      const acabamento = e.target.value.trim();
                      if (acabamento === (paredeSelecionada.acabamento || "Pintura acrílica")) return;
                      registrarHistorico();
                      onChangeDados({
                        ...dados,
                        paredes: dados.paredes.map((p) =>
                          p.id === paredeSelecionada.id ? { ...p, acabamento } : p
                        ),
                      });
                    }}
                    className="h-8 text-[11px]"
                    aria-label="Descrição da pintura da parede"
                    placeholder="Ex.: Tinta acrílica fosca"
                  />
                </div>
              </div>

              {/* Alterar Espessura */}
              <div>
                <span className="text-slate-500 block text-[10px] mb-1">Espessura:</span>
                <div className="grid grid-cols-3 gap-1">
                  {[0.1, 0.15, 0.2].map((esp) => (
                    <Button
                      key={esp}
                      size="icon-xs"
                      variant={paredeSelecionada.espessura === esp ? "default" : "outline"}
                      className="text-[10px] h-6 w-full font-mono bg-white"
                      onClick={() => {
                        registrarHistorico();
                        onChangeDados({
                          ...dados,
                          paredes: dados.paredes.map((p) =>
                            p.id === paredeSelecionada.id ? { ...p, espessura: esp } : p
                          ),
                        });
                      }}
                    >
                      {Math.round(esp * 100)}cm
                    </Button>
                  ))}
                </div>
              </div>

              <Button
                size="sm"
                variant="destructive"
                className="w-full h-7 text-xs font-semibold gap-1.5"
                onClick={() => handleApagarParede(paredeSelecionada.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Excluir Parede
              </Button>
            </div>
          )}

          <div className="mt-auto text-[10px] text-slate-400 bg-slate-100 p-2 rounded">
            Atalhos: <kbd className="bg-white px-1 border rounded">Del</kbd> apagar •{" "}
            <kbd className="bg-white px-1 border rounded">Esc</kbd> cancelar •{" "}
            <kbd className="bg-white px-1 border rounded">F8</kbd> ortho •{" "}
            <kbd className="bg-white px-1 border rounded">Shift+arrastar</kbd> mover vista •{" "}
            <kbd className="bg-white px-1 border rounded">Ctrl+Z</kbd> desfazer.
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------- */}
      {/* CANVAS 2D DE ALTA PRECISÃO */}
      {/* ----------------------------------------------------------- */}
      <div className="relative flex-1 h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className={`w-full h-full touch-none select-none ${
            ferramenta === "apagar"
              ? "cursor-not-allowed"
              : ferramenta === "mao"
              ? "cursor-grab active:cursor-grabbing"
              : ferramenta === "medir"
              ? "cursor-help"
              : ferramenta === "movel"
              ? "cursor-copy"
              : "cursor-crosshair"
          }`}
          onClick={handleCanvasClick}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        />

        {/* ----------------------------------------------------------- */}
        {/* HUD FLUTUANTE SOBRE ABERTURA SELECIONADA */}
        {/* ----------------------------------------------------------- */}
        {aberturaSelecionada && aberturaScreenPos && (
          <div
            className="absolute z-30 pointer-events-auto flex items-center gap-1 bg-slate-900/95 backdrop-blur-md text-white px-2 py-1.5 rounded-lg shadow-xl border border-slate-700 -translate-x-1/2 -translate-y-[120%] animate-in zoom-in-95 duration-100"
            style={{ left: `${aberturaScreenPos.x}px`, top: `${aberturaScreenPos.y}px` }}
          >
            <div className="flex items-center gap-1 pr-1.5 border-r border-slate-700 text-xs font-semibold text-amber-400">
              {aberturaSelecionada.tipo === "porta" ? (
                <DoorOpen className="w-3.5 h-3.5" />
              ) : (
                <AppWindow className="w-3.5 h-3.5" />
              )}
              <span>{aberturaSelecionada.largura.toFixed(2)}m</span>
            </div>

            <Button
              size="icon-xs"
              variant="ghost"
              className="h-6 w-6 text-slate-200 hover:text-white hover:bg-slate-800"
              onClick={() => handleDeslocarAbertura(aberturaSelecionada.id, -0.1)}
              title="Deslocar 10cm para a esquerda"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>

            <Button
              size="icon-xs"
              variant="ghost"
              className="h-6 px-1.5 text-[11px] text-slate-200 hover:text-white hover:bg-slate-800 gap-1 font-normal"
              onClick={() => handleCentralizarAbertura(aberturaSelecionada.id)}
              title="Centralizar no vão"
            >
              <AlignCenter className="w-3 h-3 text-amber-400" />
            </Button>

            <Button
              size="icon-xs"
              variant="ghost"
              className="h-6 w-6 text-slate-200 hover:text-white hover:bg-slate-800"
              onClick={() => handleDeslocarAbertura(aberturaSelecionada.id, 0.1)}
              title="Deslocar 10cm para a direita"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>

            {aberturaSelecionada.tipo === "porta" && (
              <Button
                size="icon-xs"
                variant="ghost"
                className="h-6 w-6 text-slate-200 hover:text-white hover:bg-slate-800"
                onClick={() => handleInverterPorta(aberturaSelecionada.id)}
                title="Inverter lado de abertura da folha"
              >
                <FlipHorizontal className="w-3.5 h-3.5 text-amber-400" />
              </Button>
            )}

            <Button
              size="icon-xs"
              variant="destructive"
              className="h-6 px-2 text-xs font-bold gap-1 bg-red-600 hover:bg-red-700 text-white ml-1 shadow-sm"
              onClick={() => handleApagarAbertura(aberturaSelecionada.id)}
              title="Apagar exclusivamente este vão"
            >
              <Trash2 className="w-3.5 h-3.5" /> Apagar Vão
            </Button>
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* HUD FLUTUANTE SOBRE MÓVEL SELECIONADO */}
        {/* ----------------------------------------------------------- */}
        {movelSelecionado && movelScreenPos && (
          <div
            className="absolute z-30 pointer-events-auto flex items-center gap-1.5 bg-slate-900/95 backdrop-blur-md text-white px-2 py-1.5 rounded-lg shadow-xl border border-slate-700 -translate-x-1/2 -translate-y-[130%] animate-in zoom-in-95 duration-100"
            style={{ left: `${movelScreenPos.x}px`, top: `${movelScreenPos.y}px` }}
          >
            <span className="text-xs font-bold text-amber-400 pr-1.5 border-r border-slate-700">
              {movelSelecionado.nome}
            </span>

            <Button
              size="icon-xs"
              variant="ghost"
              className="h-6 px-2 text-xs text-slate-200 hover:text-white hover:bg-slate-800 gap-1 font-medium"
              onClick={() => handleGirarMovel(movelSelecionado.id)}
              title="Girar 90 graus"
            >
              <RotateCw className="w-3 h-3 text-amber-400" /> Girar 90°
            </Button>

            <Button
              size="icon-xs"
              variant="destructive"
              className="h-6 px-2 text-xs font-bold gap-1 bg-red-600 hover:bg-red-700 text-white ml-1 shadow-sm"
              onClick={() => handleApagarMovel(movelSelecionado.id)}
              title="Apagar este móvel"
            >
              <Trash2 className="w-3.5 h-3.5" /> Apagar
            </Button>
          </div>
        )}

        {/* Instruções de Inserção de Móvel Ativo */}
        {ferramenta === "movel" && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-amber-600 text-white text-xs px-3.5 py-1.5 rounded-full shadow-lg flex items-center gap-2">
            <span>
              Clique no ambiente para posicionar: <strong>{CATALOGO_MOVEIS[tipoMovelAtivo].nome}</strong>
            </span>
            <Button
              size="icon-xs"
              variant="ghost"
              className="h-5 px-1.5 text-[10px] text-white hover:bg-amber-700 bg-amber-800"
              onClick={() => setFerramenta("selecionar")}
            >
              Cancelar
            </Button>
          </div>
        )}

        {/* Instruções de Parede Contínua */}
        {ferramenta === "parede" && pontoInicial && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-blue-600 text-white text-xs px-3 py-1.5 rounded-full shadow-lg flex items-center gap-2">
            <span>Clique para continuar a parede (ESC para encerrar)</span>
            <Button
              size="icon-xs"
              variant="ghost"
              className="h-5 px-1.5 text-[10px] text-white hover:bg-blue-700 bg-blue-800"
              onClick={() => {
                setPontoInicial(null);
                cadeiaParedes.current = [];
              }}
            >
              Concluir
            </Button>
          </div>
        )}

        {/* Planta em branco */}
        {dados.paredes.length === 0 && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md px-4 py-2 rounded-lg text-xs text-slate-600 flex items-center gap-2 pointer-events-none">
            <Square className="w-4 h-4 text-primary shrink-0" />
            <span>
              <strong>Planta em branco:</strong> Clique em <strong>+ Novo Cômodo</strong> para gerar uma sala rápida ou desenhe com <strong>Parede</strong>.
            </span>
          </div>
        )}

        {/* Controles de Zoom Flutuantes */}
        <div className="absolute bottom-3 right-3 z-10 flex gap-1 bg-white/90 backdrop-blur-xs p-1 rounded-md border border-slate-200 shadow-sm">
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={() => alterarZoomCentralizado(1.2)}
            title="Aumentar Zoom"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={() => alterarZoomCentralizado(0.8)}
            title="Diminuir Zoom"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={() => enquadrarPlanta(dados)}
            title="Zoom Total: mostrar toda a planta"
          >
            <Maximize className="w-3.5 h-3.5" />
          </Button>
        </div>

        {/* Coordenadas e Ortho */}
        <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 pointer-events-none">
          {pontoCursor && (
            <div className="text-[11px] text-slate-500 bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded border border-slate-200">
              X: {pontoCursor.x.toFixed(2)} m • Y: {pontoCursor.y.toFixed(2)} m
            </div>
          )}
          <div
            className={`text-[10px] font-mono px-2 py-1 rounded border font-semibold ${
              modoOrtho
                ? "bg-blue-50 text-blue-700 border-blue-200"
                : "bg-slate-50 text-slate-400 border-slate-200"
            }`}
          >
            ORTHO: {modoOrtho ? "LIGADO (90°)" : "DESLIGADO"}
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------- */}
      {/* MODAL: BIBLIOTECA DE MÓVEIS 2D/3D */}
      {/* ----------------------------------------------------------- */}
      <Dialog open={modalMobiliaAberto} onOpenChange={setModalMobiliaAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Armchair className="w-5 h-5 text-amber-600" /> Biblioteca de Mobiliário 2D & 3D
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <p className="text-xs text-slate-500">
              Selecione o móvel desejado e clique no ambiente da planta para inseri-lo:
            </p>

            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(CATALOGO_MOVEIS) as TipoMovel[]).map((tipoKey) => {
                const item = CATALOGO_MOVEIS[tipoKey];
                return (
                  <button
                    key={tipoKey}
                    type="button"
                    className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 transition-colors text-left"
                    onClick={() => {
                      setTipoMovelAtivo(tipoKey);
                      setFerramenta("movel");
                      setModalMobiliaAberto(false);
                      toast.info(`Clique na planta para posicionar: ${item.nome}`);
                    }}
                  >
                    <span className="text-xl shrink-0">{item.icone}</span>
                    <div className="overflow-hidden">
                      <div className="text-xs font-bold text-slate-800 truncate">{item.nome}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {item.largura}m x {item.comprimento}m
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalMobiliaAberto(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ----------------------------------------------------------- */}
      {/* MODAL PARA CRIAÇÃO RÁPIDA DE CÔMODOS */}
      {/* ----------------------------------------------------------- */}
      <Dialog open={modalComodoAberto} onOpenChange={setModalComodoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <BoxSelect className="w-5 h-5 text-emerald-600" /> Adicionar Cômodo Paramétrico
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                Nome do Ambiente
              </Label>
              <Input
                value={comodoNome}
                onChange={(e) => setComodoNome(e.target.value)}
                placeholder="Ex: Quarto, Suíte, Sala de Estar"
                className="h-9 text-sm"
              />
              <div className="flex flex-wrap gap-1 mt-2">
                {["Quarto", "Suíte", "Sala de Estar", "Cozinha", "Banheiro", "Varanda", "Garagem"].map(
                  (sugestao) => (
                    <Button
                      key={sugestao}
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      className="text-[11px] h-6 px-2 w-auto font-normal"
                      onClick={() => setComodoNome(sugestao)}
                    >
                      {sugestao}
                    </Button>
                  )
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                  Largura (metros)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  max="50"
                  value={comodoLargura}
                  onChange={(e) => setComodoLargura(e.target.value)}
                  className="h-9 text-sm font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                  Comprimento (metros)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  max="50"
                  value={comodoComprimento}
                  onChange={(e) => setComodoComprimento(e.target.value)}
                  className="h-9 text-sm font-mono"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <span className="text-slate-500">Área Estimada do Piso:</span>
              <span className="font-bold text-slate-900 font-mono text-sm">
                {((parseFloat(comodoLargura) || 0) * (parseFloat(comodoComprimento) || 0)).toFixed(2)} m²
              </span>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalComodoAberto(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1.5"
              onClick={handleCriarComodoRapido}
            >
              <Plus className="w-4 h-4" /> Gerar Cômodo 2D & 3D
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ----------------------------------------------------------- */}
      {/* MODAL DE EDIÇÃO DE AMBIENTE & PISO */}
      {/* ----------------------------------------------------------- */}
      <Dialog open={modalEditarAmbienteAberto} onOpenChange={setModalEditarAmbienteAberto}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Type className="w-5 h-5 text-indigo-600" /> Editar Ambiente & Acabamentos
            </DialogTitle>
          </DialogHeader>

          {ambienteEmEdicao && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Nome do Ambiente
                </Label>
                <Input
                  value={ambienteEmEdicao.nome}
                  onChange={(e) =>
                    setAmbienteEmEdicao({ ...ambienteEmEdicao, nome: e.target.value })
                  }
                  className="h-9 text-sm"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                  Escolha o Acabamento do Piso (2D & 3D):
                </Label>
                <div className="space-y-1.5">
                  {PRESETS_PISOS.map((p) => (
                    <button
                      key={p.nome}
                      type="button"
                      className={`w-full text-left p-2 rounded-md border text-xs flex items-center justify-between transition-colors ${
                        ambienteEmEdicao.pisoAcabamento === p.nome
                          ? "bg-indigo-50 border-indigo-400 font-semibold text-indigo-900"
                          : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                      onClick={() =>
                        setAmbienteEmEdicao({
                          ...ambienteEmEdicao,
                          pisoAcabamento: p.nome,
                          pisoCor: p.cor,
                        })
                      }
                    >
                      <span>{p.tag}</span>
                      {ambienteEmEdicao.pisoAcabamento === p.nome && (
                        <Check className="w-4 h-4 text-indigo-600" />
                      )}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-[48px_1fr] gap-2 mt-2">
                  <Input
                    type="color"
                    value={ambienteEmEdicao.pisoCor || "#f8fafc"}
                    onChange={(e) => setAmbienteEmEdicao({ ...ambienteEmEdicao, pisoCor: e.target.value })}
                    className="h-9 p-1"
                    aria-label="Cor personalizada do piso"
                  />
                  <Input
                    value={ambienteEmEdicao.pisoAcabamento || ""}
                    onChange={(e) =>
                      setAmbienteEmEdicao({ ...ambienteEmEdicao, pisoAcabamento: e.target.value })
                    }
                    className="h-9 text-xs"
                    placeholder="Outro acabamento de piso"
                    aria-label="Acabamento personalizado do piso"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                  Pintura / acabamento das paredes
                </Label>
                <Input
                  value={ambienteEmEdicao.paredeAcabamento || ""}
                  onChange={(e) =>
                    setAmbienteEmEdicao({ ...ambienteEmEdicao, paredeAcabamento: e.target.value })
                  }
                  className="h-9 text-xs"
                  placeholder="Ex.: Pintura acrílica fosca lavável"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1.5 block">
                  Teto / forro
                </Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESETS_TETOS.map((acabamento) => (
                    <Button
                      key={acabamento}
                      type="button"
                      size="sm"
                      variant={ambienteEmEdicao.tetoAcabamento === acabamento ? "default" : "outline"}
                      className="h-7 text-[10px]"
                      onClick={() => setAmbienteEmEdicao({ ...ambienteEmEdicao, tetoAcabamento: acabamento })}
                    >
                      {acabamento}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-[48px_1fr] gap-2">
                  <Input
                    type="color"
                    value={ambienteEmEdicao.tetoCor || "#ffffff"}
                    onChange={(e) => setAmbienteEmEdicao({ ...ambienteEmEdicao, tetoCor: e.target.value })}
                    className="h-9 p-1"
                    aria-label="Cor personalizada do teto"
                  />
                  <Input
                    value={ambienteEmEdicao.tetoAcabamento || ""}
                    onChange={(e) =>
                      setAmbienteEmEdicao({ ...ambienteEmEdicao, tetoAcabamento: e.target.value })
                    }
                    className="h-9 text-xs"
                    placeholder="Outro acabamento de teto"
                    aria-label="Acabamento personalizado do teto"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                <span className="text-slate-500">Área Calculada:</span>
                <span className="font-bold text-slate-900 font-mono text-sm">
                  {ambienteEmEdicao.area.toFixed(2)} m²
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalEditarAmbienteAberto(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
              onClick={() => {
                if (ambienteEmEdicao) {
                  registrarHistorico();
                  onChangeDados({
                    ...dados,
                    ambientes: dados.ambientes.map((amb) =>
                      amb.id === ambienteEmEdicao.id ? ambienteEmEdicao : amb
                    ),
                  });
                  toast.success("Ambiente e acabamentos atualizados no 2D e 3D!");
                }
                setModalEditarAmbienteAberto(false);
              }}
            >
              Salvar Alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
}

function calcularAreaPoligono(pontos: Ponto2D[]): number {
  let area = 0;
  for (let i = 0; i < pontos.length; i++) {
    const j = (i + 1) % pontos.length;
    area += pontos[i].x * pontos[j].y;
    area -= pontos[j].x * pontos[i].y;
  }
  return Math.abs(area / 2);
}

function pontoDentroPoligono(ponto: Ponto2D, poligono: Ponto2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const xi = poligono[i].x,
      yi = poligono[i].y;
    const xj = poligono[j].x,
      yj = poligono[j].y;

    const intersect =
      yi > ponto.y !== yj > ponto.y && ponto.x < ((xj - xi) * (ponto.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}






