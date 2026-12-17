import React, { useMemo, useState, useEffect } from 'react';
import { useRamoxContext } from '../services/RamoxContextComponent';
import {
  findProductHelper,
  formatOrderCode,
  toValidUUID,
} from '../services/ramoxContext';
import {
  Branch,
  BranchOrder,
  DispatchBoard,
  DispatchOrderScope,
} from '../types';
import { DEFAULT_DELIVERY_ROUTES } from '../services/mockDb';
import ExportExcelModal from '../components/ExportExcelModal';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit,
  Layers,
  MapPin,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from 'sonner';

interface DispatchBoardModuleProps {
  onNavigateLogisticsTab?: (tab: string) => void;
}

type TableFilterMode = 'all' | 'missing' | 'in_progress' | 'dispatched';

const ORDER_STATUS_META: Record<
  string,
  { label: string; toneClass: string; stageBucket: 'pending' | 'prep' | 'dispatched' }
> = {
  pending: {
    label: 'Pendente de Aprovação',
    toneClass: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
    stageBucket: 'pending',
  },
  discrepancy: {
    label: 'Divergência Relatada',
    toneClass: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
    stageBucket: 'pending',
  },
  approved: {
    label: 'Aprovado (Aguard. Separação)',
    toneClass: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
    stageBucket: 'prep',
  },
  picking: {
    label: 'Em Separação',
    toneClass: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/30',
    stageBucket: 'prep',
  },
  picked: {
    label: 'Separado',
    toneClass: 'text-blue-300 bg-blue-500/10 border-blue-500/30',
    stageBucket: 'prep',
  },
  invoiced: {
    label: 'Faturado',
    toneClass: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/30',
    stageBucket: 'prep',
  },
  loading: {
    label: 'Carregando',
    toneClass: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
    stageBucket: 'prep',
  },
  shipped: {
    label: 'Em Trânsito',
    toneClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
    stageBucket: 'dispatched',
  },
  delivered: {
    label: 'Entregue',
    toneClass: 'text-emerald-200 bg-emerald-500/20 border-emerald-400/40',
    stageBucket: 'dispatched',
  },
};

const SCOPE_LABELS: Record<DispatchOrderScope, string> = {
  branch_order: 'Somente Pedidos de Filial',
  distribution: 'Somente Distribuições',
  all: 'Filial e Distribuições',
};

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateBr(ymd: string): string {
  if (!ymd) return '-';
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function isDistributionOrder(o: BranchOrder): boolean {
  return (
    o.orderType === 'distribution' ||
    o.orderType === 'epi' ||
    (o.notes || '').toLowerCase().includes('distribui') ||
    (o.approvedBy || '').toLowerCase().includes('distribui')
  );
}

function isEpiOrder(o: BranchOrder): boolean {
  return (
    o.orderType === 'epi' ||
    (o.notes || '').toLowerCase().includes('epi') ||
    (o.approvedBy || '').toLowerCase().includes('epi')
  );
}

export function DispatchBoardModule({ onNavigateLogisticsTab }: DispatchBoardModuleProps) {
  const {
    branches,
    branchOrders,
    products,
    deliveryRoutes = DEFAULT_DELIVERY_ROUTES,
    dispatchBoards = [],
    createDispatchBoard,
    updateDispatchBoard,
    deleteDispatchBoard,
  } = useRamoxContext();

  const [selectedBoardId, setSelectedBoardId] = useState<string>('');
  const [tableFilter, setTableFilter] = useState<TableFilterMode>('all');
  const [stageStatusFilter, setStageStatusFilter] = useState<string>('all');
  const [tableSearch, setTableSearch] = useState('');

  // Modal Criar / Editar Expedição
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formScope, setFormScope] = useState<DispatchOrderScope>('branch_order');
  const [formBranchIds, setFormBranchIds] = useState<string[]>([]);
  const [formSourceRoutes, setFormSourceRoutes] = useState<string[]>([]);
  const [formNotes, setFormNotes] = useState('');
  const [branchPickerSearch, setBranchPickerSearch] = useState('');

  // Modal Confirmação de Exclusão
  const [deleteTargetBoard, setDeleteTargetBoard] = useState<DispatchBoard | null>(null);

  // Seleciona automaticamente o primeiro quadro disponível
  useEffect(() => {
    if (dispatchBoards.length === 0) {
      setSelectedBoardId('');
      return;
    }
    if (!selectedBoardId || !dispatchBoards.some((b) => b.id === selectedBoardId)) {
      setSelectedBoardId(dispatchBoards[0].id);
    }
  }, [dispatchBoards, selectedBoardId]);

  const activeBoard = useMemo(
    () => dispatchBoards.find((b) => b.id === selectedBoardId) || null,
    [dispatchBoards, selectedBoardId]
  );

  // Reseta filtros de tabela ao trocar de quadro
  useEffect(() => {
    setTableFilter('all');
    setStageStatusFilter('all');
    setTableSearch('');
  }, [selectedBoardId]);

  const findBranchByIdOrRef = (branchRef?: string): Branch | undefined => {
    if (!branchRef) return undefined;
    const clean = branchRef.trim().toLowerCase();
    return branches.find(
      (b) =>
        b.id.toLowerCase() === clean ||
        toValidUUID(b.id) === toValidUUID(branchRef) ||
        b.name.toLowerCase() === clean ||
        (b.code && b.code.toLowerCase() === clean)
    );
  };

  const applyFormDatePreset = (preset: 'today' | 'week' | '7days' | 'month') => {
    const now = new Date();
    if (preset === 'today') {
      const str = formatYMD(now);
      setFormStartDate(str);
      setFormEndDate(str);
    } else if (preset === '7days') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setFormStartDate(formatYMD(start));
      setFormEndDate(formatYMD(now));
    } else if (preset === 'week') {
      const day = now.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(now);
      monday.setDate(now.getDate() + diffToMonday);
      const saturday = new Date(monday);
      saturday.setDate(monday.getDate() + 5);
      setFormStartDate(formatYMD(monday));
      setFormEndDate(formatYMD(saturday));
    } else {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setFormStartDate(formatYMD(firstDay));
      setFormEndDate(formatYMD(lastDay));
    }
  };

  const openCreateModal = (duplicateFrom?: DispatchBoard) => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    setEditingBoardId(null);
    setBranchPickerSearch('');

    if (duplicateFrom) {
      setFormName(`${duplicateFrom.name} (Cópia)`);
      setFormStartDate(formatYMD(firstDay));
      setFormEndDate(formatYMD(lastDay));
      setFormScope(duplicateFrom.orderScope);
      setFormBranchIds([...duplicateFrom.branchIds]);
      setFormSourceRoutes([...(duplicateFrom.sourceRouteKeys || [])]);
      setFormNotes(duplicateFrom.notes || '');
    } else {
      setFormName('');
      setFormStartDate(formatYMD(firstDay));
      setFormEndDate(formatYMD(lastDay));
      setFormScope('branch_order');
      setFormBranchIds([]);
      setFormSourceRoutes([]);
      setFormNotes('');
    }
    setIsFormOpen(true);
  };

  const openEditModal = (board: DispatchBoard) => {
    setEditingBoardId(board.id);
    setFormName(board.name);
    setFormStartDate(board.startDate);
    setFormEndDate(board.endDate);
    setFormScope(board.orderScope);
    setFormBranchIds([...board.branchIds]);
    setFormSourceRoutes([...(board.sourceRouteKeys || [])]);
    setFormNotes(board.notes || '');
    setBranchPickerSearch('');
    setIsFormOpen(true);
  };

  const handleToggleRouteImport = (dayKey: string) => {
    const route = deliveryRoutes.find((r) => r.dayKey === dayKey);
    if (!route) return;
    const validRouteBranchIds = route.branchIds.filter((id) =>
      branches.some((b) => b.id === id || toValidUUID(b.id) === toValidUUID(id))
    );
    if (validRouteBranchIds.length === 0) {
      toast.info(`A rota de ${route.dayName} não possui filiais cadastradas.`);
      return;
    }

    const normalizedExisting = new Set(formBranchIds);
    const resolvedIds = validRouteBranchIds.map((id) => {
      const match = findBranchByIdOrRef(id);
      return match ? match.id : id;
    });

    const isAlreadyImported = formSourceRoutes.includes(dayKey);
    if (isAlreadyImported) {
      // Remove rota da lista de marcadas e desmarca filiais que vieram dela (exceto se pertencerem a outra rota selecionada)
      const remainingRoutes = formSourceRoutes.filter((k) => k !== dayKey);
      const protectedByOtherRoutes = new Set<string>();
      remainingRoutes.forEach((k) => {
        const other = deliveryRoutes.find((r) => r.dayKey === k);
        other?.branchIds.forEach((id) => {
          const m = findBranchByIdOrRef(id);
          protectedByOtherRoutes.add(m ? m.id : id);
        });
      });
      setFormSourceRoutes(remainingRoutes);
      setFormBranchIds(
        formBranchIds.filter(
          (id) => !resolvedIds.includes(id) || protectedByOtherRoutes.has(id)
        )
      );
      toast.info(`Rota ${route.dayName} removida da seleção.`);
    } else {
      resolvedIds.forEach((id) => normalizedExisting.add(id));
      setFormSourceRoutes([...formSourceRoutes, dayKey]);
      setFormBranchIds(Array.from(normalizedExisting));
      toast.success(
        `${resolvedIds.length} filial(is) da rota de ${route.dayName} adicionada(s).`
      );
    }
  };

  const handleToggleBranchInForm = (branchId: string) => {
    setFormBranchIds((prev) =>
      prev.includes(branchId)
        ? prev.filter((id) => id !== branchId)
        : [...prev, branchId]
    );
  };

  const handleSaveBoard = () => {
    const cleanName = formName.trim();
    if (!cleanName) {
      toast.error('Informe um nome para identificar o Quadro de Expedição.');
      return;
    }
    if (!formStartDate || !formEndDate) {
      toast.error('Selecione a data inicial e a data final da expedição.');
      return;
    }
    if (formStartDate > formEndDate) {
      toast.error('A data inicial não pode ser maior que a data final.');
      return;
    }
    if (formBranchIds.length === 0) {
      toast.error('Selecione ao menos uma filial prevista para a expedição.');
      return;
    }

    if (editingBoardId) {
      updateDispatchBoard(editingBoardId, {
        name: cleanName,
        startDate: formStartDate,
        endDate: formEndDate,
        orderScope: formScope,
        branchIds: formBranchIds,
        sourceRouteKeys: formSourceRoutes,
        notes: formNotes.trim(),
      });
      setSelectedBoardId(editingBoardId);
      toast.success(`Quadro "${cleanName}" atualizado com sucesso!`);
    } else {
      const created = createDispatchBoard({
        name: cleanName,
        startDate: formStartDate,
        endDate: formEndDate,
        orderScope: formScope,
        branchIds: formBranchIds,
        sourceRouteKeys: formSourceRoutes,
        notes: formNotes.trim(),
      });
      setSelectedBoardId(created.id);
      toast.success(`Quadro "${cleanName}" criado com ${formBranchIds.length} filial(is) prevista(s)!`);
    }
    setIsFormOpen(false);
  };

  const filteredPickerBranches = useMemo(() => {
    const q = branchPickerSearch.toLowerCase().trim();
    const sorted = [...branches].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', 'pt-BR')
    );
    if (!q) return sorted;
    return sorted.filter(
      (b) =>
        (b.name || '').toLowerCase().includes(q) ||
        (b.code || '').toLowerCase().includes(q) ||
        (b.location || '').toLowerCase().includes(q) ||
        (b.manager || '').toLowerCase().includes(q)
    );
  }, [branches, branchPickerSearch]);

  // Motor Analítico: cruza Filiais Previstas do Quadro Ativo vs Pedidos no Período
  const boardAnalysis = useMemo(() => {
    if (!activeBoard) return null;

    // 1. Filtra pedidos pelo período e pelo escopo configurado
    const matchingOrdersByBranch = new Map<
      string,
      { valid: BranchOrder[]; rejected: BranchOrder[] }
    >();

    branchOrders.forEach((order) => {
      const dist = isDistributionOrder(order);
      if (activeBoard.orderScope === 'branch_order' && dist) return;
      if (activeBoard.orderScope === 'distribution' && !dist) return;

      if (!order.createdAt) return;
      const d = new Date(order.createdAt);
      if (isNaN(d.getTime())) return;
      const orderYMD = formatYMD(d);
      if (activeBoard.startDate && orderYMD < activeBoard.startDate) return;
      if (activeBoard.endDate && orderYMD > activeBoard.endDate) return;

      const matchedBranch = findBranchByIdOrRef(order.branchId);
      const branchKey = matchedBranch?.id || order.branchId;
      if (!branchKey) return;

      const entry = matchingOrdersByBranch.get(branchKey) || {
        valid: [],
        rejected: [],
      };
      const status = (order.status || '').toLowerCase().trim();
      if (status === 'rejected') {
        entry.rejected.push(order);
      } else {
        entry.valid.push(order);
      }
      matchingOrdersByBranch.set(branchKey, entry);
    });

    // 2. Monta linha de análise para cada filial prevista
    const rows = activeBoard.branchIds.map((rawBranchId) => {
      const resolved = findBranchByIdOrRef(rawBranchId);
      const branch: Branch = resolved || {
        id: rawBranchId,
        name: `Filial #${rawBranchId}`,
        location: 'Cadastro não localizado',
        manager: '',
      };

      const entry = matchingOrdersByBranch.get(branch.id) || {
        valid: [],
        rejected: [],
      };
      const sortedValid = [...entry.valid].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
      const latestOrder = sortedValid[0] || null;
      const normalizedStatus = (latestOrder?.status || '').toLowerCase().trim();

      const totalUnits = sortedValid.reduce(
        (acc, ord) =>
          acc +
          (ord.items || []).reduce(
            (sum, it) => sum + Math.max(0, Number(it?.quantity) || 0),
            0
          ),
        0
      );

      const totalEstimatedValue = sortedValid.reduce((acc, ord) => {
        const itemsVal = (ord.items || []).reduce((sum, it) => {
          const p = findProductHelper(products, it.productId);
          return sum + (p ? p.price * Math.max(0, Number(it?.quantity) || 0) : 0);
        }, 0);
        return acc + (itemsVal || ord.totalValue || 0);
      }, 0);

      const hasOrdered = sortedValid.length > 0;
      const isDispatched =
        normalizedStatus === 'shipped' || normalizedStatus === 'delivered';

      return {
        branch,
        hasOrdered,
        isDispatched,
        orders: sortedValid,
        rejectedCount: entry.rejected.length,
        latestOrder,
        latestStatus: normalizedStatus,
        totalUnits,
        totalEstimatedValue,
      };
    });

    // Ordenação: 1) Sem pedido primeiro, 2) Em andamento, 3) Já expedidos, alfabético dentro do grupo
    rows.sort((a, b) => {
      if (a.hasOrdered !== b.hasOrdered) return a.hasOrdered ? 1 : -1;
      if (a.isDispatched !== b.isDispatched) return a.isDispatched ? 1 : -1;
      return (a.branch.name || '').localeCompare(b.branch.name || '', 'pt-BR');
    });

    const plannedCount = rows.length;
    const orderedCount = rows.filter((r) => r.hasOrdered).length;
    const missingCount = plannedCount - orderedCount;
    const dispatchedCount = rows.filter((r) => r.isDispatched).length;
    const inProgressCount = orderedCount - dispatchedCount;

    const statusCounts: Record<string, number> = {
      missing: missingCount,
      pending: 0,
      discrepancy: 0,
      approved: 0,
      picking: 0,
      picked: 0,
      invoiced: 0,
      loading: 0,
      shipped: 0,
      delivered: 0,
    };

    rows.forEach((r) => {
      if (r.hasOrdered && r.latestStatus in statusCounts) {
        statusCounts[r.latestStatus] += 1;
      }
    });

    return {
      rows,
      plannedCount,
      orderedCount,
      missingCount,
      dispatchedCount,
      inProgressCount,
      statusCounts,
    };
  }, [activeBoard, branchOrders, branches, products]);

  const filteredRows = useMemo(() => {
    if (!boardAnalysis) return [];
    return boardAnalysis.rows.filter((row) => {
      if (tableFilter === 'missing' && row.hasOrdered) return false;
      if (tableFilter === 'in_progress' && (!row.hasOrdered || row.isDispatched))
        return false;
      if (tableFilter === 'dispatched' && !row.isDispatched) return false;

      if (stageStatusFilter !== 'all') {
        if (stageStatusFilter === 'missing' && row.hasOrdered) return false;
        if (
          stageStatusFilter !== 'missing' &&
          row.latestStatus !== stageStatusFilter
        )
          return false;
      }

      if (tableSearch.trim()) {
        const q = tableSearch.toLowerCase().trim();
        const matchBranch =
          (row.branch.name || '').toLowerCase().includes(q) ||
          (row.branch.code || '').toLowerCase().includes(q) ||
          (row.branch.location || '').toLowerCase().includes(q) ||
          (row.branch.manager || '').toLowerCase().includes(q);
        const matchOrder = row.orders.some(
          (o) =>
            formatOrderCode(o).toLowerCase().includes(q) ||
            (o.id || '').toLowerCase().includes(q)
        );
        if (!matchBranch && !matchOrder) return false;
      }

      return true;
    });
  }, [boardAnalysis, tableFilter, stageStatusFilter, tableSearch]);

  const handleCopyMissingBranches = () => {
    if (!activeBoard || !boardAnalysis) return;
    const missing = boardAnalysis.rows.filter((r) => !r.hasOrdered);
    if (missing.length === 0) {
      toast.info('Todas as filiais previstas já realizaram pedido nesta expedição!');
      return;
    }
    const header = `${activeBoard.name} (${formatDateBr(activeBoard.startDate)} a ${formatDateBr(activeBoard.endDate)}) — Filiais ainda sem pedido (${missing.length}/${boardAnalysis.plannedCount}):`;
    const lines = missing.map(
      (r) =>
        `• ${r.branch.code ? `${r.branch.code} - ` : ''}${r.branch.name} (${r.branch.location})`
    );
    navigator.clipboard.writeText(`${header}\n${lines.join('\n')}`);
    toast.success(`Lista com ${missing.length} filial(is) sem pedido copiada!`);
  };

  const navigateForStatus = (status: string) => {
    if (status === 'pending' || status === 'discrepancy') {
      window.dispatchEvent(new CustomEvent('navigate-tab', { detail: 'admin_approval' }));
      return;
    }
    if (!onNavigateLogisticsTab) return;
    if (status === 'approved' || status === 'picking') {
      onNavigateLogisticsTab('picking_cities');
    } else if (status === 'picked' || status === 'invoiced' || status === 'loading') {
      onNavigateLogisticsTab('loading');
    } else if (status === 'shipped' || status === 'delivered') {
      onNavigateLogisticsTab('ready');
    }
  };

  const pipelineStages = [
    { key: 'missing', label: 'Sem Pedido', count: boardAnalysis?.statusCounts.missing || 0, activeCls: 'bg-rose-500/20 text-rose-200 border-rose-500/50', idleCls: 'text-rose-300 border-rose-900/50 hover:bg-rose-950/40' },
    { key: 'pending', label: 'Pendente', count: boardAnalysis?.statusCounts.pending || 0, activeCls: 'bg-amber-500/20 text-amber-200 border-amber-500/50', idleCls: 'text-amber-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'approved', label: 'Aprovado', count: boardAnalysis?.statusCounts.approved || 0, activeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50', idleCls: 'text-slate-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'picking', label: 'Em Separação', count: boardAnalysis?.statusCounts.picking || 0, activeCls: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50', idleCls: 'text-cyan-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'picked', label: 'Separado', count: boardAnalysis?.statusCounts.picked || 0, activeCls: 'bg-blue-500/20 text-blue-200 border-blue-500/50', idleCls: 'text-slate-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'invoiced', label: 'Faturado', count: boardAnalysis?.statusCounts.invoiced || 0, activeCls: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/50', idleCls: 'text-slate-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'loading', label: 'Carregando', count: boardAnalysis?.statusCounts.loading || 0, activeCls: 'bg-sky-500/20 text-sky-200 border-sky-500/50', idleCls: 'text-slate-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'shipped', label: 'Em Trânsito', count: boardAnalysis?.statusCounts.shipped || 0, activeCls: 'bg-emerald-500/25 text-emerald-200 border-emerald-500/50', idleCls: 'text-emerald-300 border-slate-800 hover:bg-slate-800/80' },
    { key: 'delivered', label: 'Entregue', count: boardAnalysis?.statusCounts.delivered || 0, activeCls: 'bg-emerald-600/25 text-emerald-100 border-emerald-400/50', idleCls: 'text-emerald-200 border-slate-800 hover:bg-slate-800/80' },
  ];

  return (
    <div className="space-y-6">
      {/* Barra Superior do Quadro de Expedição */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xl font-bold text-white tracking-tight">
              Quadro de Expedição
            </h3>
            {dispatchBoards.length > 0 && (
              <select
                value={selectedBoardId}
                onChange={(e) => setSelectedBoardId(e.target.value)}
                aria-label="Selecionar quadro de expedição"
                className="bg-slate-950 border border-slate-700 rounded-lg h-9 px-3 text-sm font-semibold text-cyan-300 focus:outline-none focus:ring-1 focus:ring-cyan-500 max-w-full sm:min-w-[280px]"
              >
                {dispatchBoards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name} ({board.branchIds.length} filiais)
                  </option>
                ))}
              </select>
            )}
          </div>
          {activeBoard ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
              <span>
                Período: <strong className="text-slate-200 tabular-nums">{formatDateBr(activeBoard.startDate)}</strong> até{' '}
                <strong className="text-slate-200 tabular-nums">{formatDateBr(activeBoard.endDate)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Escopo: <strong className="text-cyan-300">{SCOPE_LABELS[activeBoard.orderScope]}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {activeBoard.branchIds.length} filiais previstas
              </span>
              {activeBoard.notes && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300 truncate max-w-md" title={activeBoard.notes}>
                    {activeBoard.notes}
                  </span>
                </>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              Crie uma expedição específica para comparar filiais previstas na carga versus pedidos recebidos e acompanhar cada status.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeBoard && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openEditModal(activeBoard)}
                className="h-9 px-3.5 bg-slate-950 border-slate-800 text-slate-200 hover:bg-slate-800 hover:text-white text-xs font-semibold whitespace-nowrap"
              >
                <Edit size={14} className="mr-1.5 text-cyan-400" /> Editar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openCreateModal(activeBoard)}
                className="h-9 px-3.5 bg-slate-950 border-slate-800 text-slate-200 hover:bg-slate-800 hover:text-white text-xs font-semibold whitespace-nowrap"
                title="Criar nova expedição aproveitando as mesmas filiais"
              >
                <Copy size={14} className="mr-1.5 text-slate-400" /> Duplicar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteTargetBoard(activeBoard)}
                className="h-9 px-3 bg-rose-950/40 border-rose-900/60 text-rose-300 hover:bg-rose-900/60 text-xs font-semibold whitespace-nowrap"
              >
                <Trash2 size={14} className="mr-1" /> Excluir
              </Button>
            </>
          )}
          <Button
            type="button"
            onClick={() => openCreateModal()}
            className="h-9 px-4 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap"
          >
            <Plus size={15} className="mr-1.5" /> Nova Expedição
          </Button>
        </div>
      </div>

      {/* Estado Vazio quando nenhuma expedição existe ainda */}
      {!activeBoard || !boardAnalysis ? (
        <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-12 text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-cyan-400">
            <Truck size={28} />
          </div>
          <div className="max-w-lg space-y-1.5">
            <h4 className="text-lg font-bold text-white">Nenhuma expedição criada</h4>
            <p className="text-sm text-slate-400">
              Monte um Quadro de Expedição selecionando filiais manualmente ou importando uma rota cadastrada para comparar o que deveria ser expedido com os pedidos recebidos no período.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => openCreateModal()}
            className="h-10 px-5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
          >
            <Plus size={16} className="mr-2" /> Criar Primeira Expedição
          </Button>
        </div>
      ) : (
        <>
          {/* Faixa de KPIs: Previsto vs Pedido vs Faltante vs Expedido */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-400">Previstas na Expedição</p>
                <p className="text-2xl font-black text-white tabular-nums mt-1">
                  {boardAnalysis.plannedCount}{' '}
                  <span className="text-xs font-medium text-slate-400">filiais</span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Meta planejada da carga</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
                <MapPin size={18} />
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-cyan-400">Com Pedido no Período</p>
                <p className="text-2xl font-black text-white tabular-nums mt-1">
                  {boardAnalysis.orderedCount}{' '}
                  <span className="text-xs font-semibold text-cyan-400">
                    ({boardAnalysis.plannedCount > 0 ? Math.round((boardAnalysis.orderedCount / boardAnalysis.plannedCount) * 100) : 0}%)
                  </span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  {boardAnalysis.orderedCount} de {boardAnalysis.plannedCount} atendidas
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400">
                <ClipboardList size={18} />
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className={`text-xs font-semibold ${boardAnalysis.missingCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  Ainda Sem Pedido
                </p>
                <p className={`text-2xl font-black tabular-nums mt-1 ${boardAnalysis.missingCount > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {boardAnalysis.missingCount}{' '}
                  <span className="text-xs font-semibold opacity-80">
                    ({boardAnalysis.plannedCount > 0 ? Math.round((boardAnalysis.missingCount / boardAnalysis.plannedCount) * 100) : 0}%)
                  </span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {boardAnalysis.missingCount > 0 ? 'Previstas sem solicitação' : 'Cobertura total da expedição'}
                </p>
              </div>
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center ${
                  boardAnalysis.missingCount > 0
                    ? 'bg-rose-500/10 border-rose-500/25 text-rose-400'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                }`}
              >
                {boardAnalysis.missingCount > 0 ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-400">Já Expedidas</p>
                <p className="text-2xl font-black text-emerald-300 tabular-nums mt-1">
                  {boardAnalysis.dispatchedCount}{' '}
                  <span className="text-xs font-semibold text-emerald-400/80">
                    de {boardAnalysis.plannedCount}
                  </span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Em trânsito ou entregues</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
                <Truck size={18} />
              </div>
            </div>
          </div>

          {/* Barra de Pipeline por Etapa (clicável para filtrar por status exato) */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Distribuição por Etapa do Pedido (atualizada automaticamente)
              </span>
              {stageStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setStageStatusFilter('all')}
                  className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
                >
                  Limpar filtro de etapa
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pipelineStages.map((st) => {
                const isActive = stageStatusFilter === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setStageStatusFilter(isActive ? 'all' : st.key)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                      isActive ? st.activeCls : `bg-slate-950/60 ${st.idleCls}`
                    }`}
                  >
                    <span>{st.label}</span>
                    <span className="font-mono tabular-nums font-bold opacity-90">{st.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Barra de Filtros, Busca e Tabela Comparativa */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTableFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    tableFilter === 'all'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  Todas ({boardAnalysis.plannedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTableFilter('missing')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    tableFilter === 'missing'
                      ? 'bg-rose-500 text-white border-rose-400'
                      : 'bg-slate-950 text-rose-300 border-rose-900/60 hover:bg-rose-950/40'
                  }`}
                >
                  Sem Pedido ({boardAnalysis.missingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTableFilter('in_progress')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    tableFilter === 'in_progress'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-amber-300 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  Em Preparo ({boardAnalysis.inProgressCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTableFilter('dispatched')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    tableFilter === 'dispatched'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-slate-950 text-emerald-300 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  Expedidas ({boardAnalysis.dispatchedCount})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <Input
                    placeholder="Buscar filial, cidade ou nº pedido..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    className="bg-slate-950 border-slate-800 text-slate-200 pl-8 h-9 text-xs"
                  />
                  {tableSearch && (
                    <button
                      type="button"
                      onClick={() => setTableSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {boardAnalysis.missingCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopyMissingBranches}
                    className="h-9 px-3 bg-slate-950 border-slate-700 text-amber-300 hover:bg-slate-800 text-xs font-bold whitespace-nowrap"
                  >
                    <Copy size={13} className="mr-1.5" /> Copiar Sem Pedido
                  </Button>
                )}

                <ExportExcelModal
                  title={`Exportar ${activeBoard.name}`}
                  description={`Comparativo Previsto vs Pedido (${formatDateBr(activeBoard.startDate)} a ${formatDateBr(activeBoard.endDate)})`}
                  data={filteredRows.map((r) => ({
                    CodigoFilial: r.branch.code || '-',
                    Filial: r.branch.name,
                    Cidade: r.branch.location || '-',
                    SituacaoExpedicao: r.hasOrdered ? 'Pedido Realizado' : 'Ainda Sem Pedido',
                    QtdPedidos: r.orders.length,
                    UltimoPedido: r.latestOrder ? `#${formatOrderCode(r.latestOrder)}` : '-',
                    DataPedido: r.latestOrder?.createdAt
                      ? new Date(r.latestOrder.createdAt).toLocaleDateString('pt-BR')
                      : '-',
                    StatusAtual: r.hasOrdered
                      ? ORDER_STATUS_META[r.latestStatus]?.label || r.latestStatus
                      : 'Aguardando Solicitação',
                    TotalUnidades: r.totalUnits,
                    ValorEstimado: r.totalEstimatedValue,
                  }))}
                  defaultFilename={`quadro_expedicao_${activeBoard.startDate}`}
                  sheetName="QuadroExpedicao"
                  columns={[
                    { key: 'CodigoFilial', label: 'Código Filial' },
                    { key: 'Filial', label: 'Filial' },
                    { key: 'Cidade', label: 'Cidade' },
                    { key: 'SituacaoExpedicao', label: 'Previsto vs Pedido' },
                    { key: 'QtdPedidos', label: 'Qtd Pedidos' },
                    { key: 'UltimoPedido', label: 'Último Pedido' },
                    { key: 'DataPedido', label: 'Data Pedido' },
                    { key: 'StatusAtual', label: 'Status Atual' },
                    { key: 'TotalUnidades', label: 'Total Unidades' },
                    { key: 'ValorEstimado', label: 'Valor Estimado (R$)' },
                  ]}
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-950/60">
                  <TableRow className="border-slate-800 hover:bg-transparent">
                    <TableHead className="text-xs font-semibold text-slate-400">Filial Prevista</TableHead>
                    <TableHead className="text-xs font-semibold text-slate-400">Previsto vs. Pedido</TableHead>
                    <TableHead className="text-xs font-semibold text-slate-400">Pedido(s) no Período</TableHead>
                    <TableHead className="text-xs font-semibold text-slate-400">Status Atual</TableHead>
                    <TableHead className="text-xs font-semibold text-slate-400 text-right">Volume / Valor</TableHead>
                    <TableHead className="text-xs font-semibold text-slate-400 text-right">Atalho</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => {
                    const statusMeta = row.hasOrdered
                      ? ORDER_STATUS_META[row.latestStatus] || {
                          label: row.latestStatus,
                          toneClass: 'text-slate-300 bg-slate-800 border-slate-700',
                          stageBucket: 'prep',
                        }
                      : null;

                    return (
                      <TableRow
                        key={row.branch.id}
                        className={`border-slate-800/70 transition-colors ${
                          !row.hasOrdered
                            ? 'bg-rose-950/10 hover:bg-rose-950/20'
                            : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <TableCell className="py-2.5">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              {row.branch.code && (
                                <span className="font-mono text-xs font-bold text-cyan-400 tabular-nums">
                                  {row.branch.code}
                                </span>
                              )}
                              <span className="font-semibold text-sm text-white">
                                {row.branch.name}
                              </span>
                            </div>
                            <span className="text-xs text-slate-400">
                              {row.branch.location}
                              {row.branch.manager ? ` · ${row.branch.manager}` : ''}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="py-2.5">
                          {row.hasOrdered ? (
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                              <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                              <span>Pedido Recebido</span>
                            </div>
                          ) : (
                            <div className="flex flex-col">
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                                <AlertCircle size={14} className="text-rose-400 shrink-0" />
                                <span>Sem Pedido no Período</span>
                              </div>
                              {row.rejectedCount > 0 && (
                                <span className="text-[11px] text-amber-400">
                                  {row.rejectedCount} pedido(s) cancelado(s)
                                </span>
                              )}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5">
                          {row.latestOrder ? (
                            <div className="flex flex-col text-xs">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-cyan-400 tabular-nums">
                                  #{formatOrderCode(row.latestOrder)}
                                </span>
                                <span className="text-slate-400">
                                  {isDistributionOrder(row.latestOrder)
                                    ? isEpiOrder(row.latestOrder)
                                      ? 'Distribuição EPI'
                                      : 'Distribuição'
                                    : 'Pedido de Filial'}
                                </span>
                                {row.orders.length > 1 && (
                                  <span className="text-slate-300 font-semibold tabular-nums">
                                    · +{row.orders.length - 1} outro(s)
                                  </span>
                                )}
                              </div>
                              <span className="text-slate-400 tabular-nums">
                                {row.latestOrder.createdAt
                                  ? new Date(row.latestOrder.createdAt).toLocaleString('pt-BR', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : '-'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              Nenhum pedido localizado na janela
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5">
                          {statusMeta ? (
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap ${statusMeta.toneClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md border border-rose-900/60 bg-rose-950/40 text-rose-300 text-xs font-semibold whitespace-nowrap">
                              Aguardando Solicitação
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5 text-right tabular-nums">
                          {row.hasOrdered ? (
                            <div className="flex flex-col items-end text-xs">
                              <span className="font-bold text-slate-200">
                                {row.totalUnits} un
                              </span>
                              <span className="text-slate-400">
                                R${' '}
                                {row.totalEstimatedValue.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5 text-right">
                          {row.hasOrdered ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => navigateForStatus(row.latestStatus)}
                              className="h-8 px-2.5 bg-slate-950 border-slate-700 text-cyan-400 hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
                            >
                              {row.latestStatus === 'pending' || row.latestStatus === 'discrepancy'
                                ? 'Ir para Aprovação'
                                : 'Ir para Etapa'}{' '}
                              <ArrowRight size={12} className="ml-1" />
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-500">Aguardando pedido</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {filteredRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <p className="text-sm text-slate-400">
                            Nenhuma filial corresponde aos filtros aplicados neste quadro.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setTableFilter('all');
                              setStageStatusFilter('all');
                              setTableSearch('');
                            }}
                            className="h-8 px-3 bg-slate-950 border-slate-800 text-cyan-400 text-xs"
                          >
                            Limpar Filtros
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}

      {/* Modal Criar / Editar Expedição */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] bg-slate-950 border-slate-800 text-slate-100 flex flex-col p-0 overflow-hidden shadow-2xl">
          <DialogHeader className="p-5 pb-4 border-b border-slate-800 bg-slate-900/60 shrink-0">
            <DialogTitle className="text-lg font-bold text-white flex items-center gap-2">
              <Layers size={18} className="text-cyan-400" />
              <span>
                {editingBoardId ? 'Editar Quadro de Expedição' : 'Novo Quadro de Expedição'}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Defina o nome, o período de datas, o tipo de pedido e selecione as filiais previstas importando de rotas cadastradas ou marcando manualmente.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 space-y-5 overflow-y-auto flex-1 custom-scrollbar">
            {/* Nome + Observação */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-300">
                  Nome da Expedição *
                </Label>
                <Input
                  placeholder="Ex: Expedição Rota Norte - Dezembro"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="bg-slate-900 border-slate-800 text-white h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-300">
                  Observação / Carga / Veículo (opcional)
                </Label>
                <Input
                  placeholder="Ex: Caminhão Baú - Motorista João"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="bg-slate-900 border-slate-800 text-white h-9 text-sm"
                />
              </div>
            </div>

            {/* Período e Escopo dos Pedidos */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1 border-t border-slate-800/80">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Calendar size={13} className="text-cyan-400" /> Período da Expedição *
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="date"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="bg-slate-900 border-slate-800 text-slate-200 h-9 text-xs w-40"
                  />
                  <span className="text-xs text-slate-500">até</span>
                  <Input
                    type="date"
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="bg-slate-900 border-slate-800 text-slate-200 h-9 text-xs w-40"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'today', label: 'Hoje' },
                    { id: 'week', label: 'Semana Atual' },
                    { id: '7days', label: 'Últimos 7 dias' },
                    { id: 'month', label: 'Mês Atual' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyFormDatePreset(p.id as any)}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Package size={13} className="text-cyan-400" /> Tipo de Pedido Contabilizado
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'branch_order', label: 'Somente Filial' },
                      { id: 'distribution', label: 'Distribuição' },
                      { id: 'all', label: 'Ambos' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormScope(opt.id)}
                      className={`h-9 px-3 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                        formScope === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">
                  Define se o quadro compara pedidos solicitados pelas filiais, distribuições em lote ou ambos.
                </p>
              </div>
            </div>

            {/* Importação de Rotas Cadastradas */}
            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <MapPin size={13} className="text-cyan-400" /> Puxar Filiais de Rota(s) Cadastrada(s)
                </Label>
                <span className="text-[11px] text-slate-400">
                  Clique nas rotas abaixo para somar suas filiais e depois ajuste manualmente se precisar
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {deliveryRoutes.map((route) => {
                  const active = formSourceRoutes.includes(route.dayKey);
                  return (
                    <button
                      key={route.dayKey}
                      type="button"
                      onClick={() => handleToggleRouteImport(route.dayKey)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {active && <Check size={12} className="text-cyan-400" />}
                      <span>{route.dayName}</span>
                      <span className="font-mono text-[11px] opacity-80 tabular-nums">
                        ({route.branchIds.length})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Seleção Manual Filial por Filial */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-slate-300">
                  Filiais Selecionadas para Expedir ({formBranchIds.length} de {branches.length})
                </Label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFormBranchIds(branches.map((b) => b.id))}
                    className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                  >
                    Selecionar Todas
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFormBranchIds([]);
                      setFormSourceRoutes([]);
                    }}
                    className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                  >
                    Limpar Seleção
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <Input
                  placeholder="Filtrar filiais por nome, código, cidade ou gerente..."
                  value={branchPickerSearch}
                  onChange={(e) => setBranchPickerSearch(e.target.value)}
                  className="bg-slate-900 border-slate-800 text-slate-200 pl-8 h-9 text-xs"
                />
              </div>

              <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/40 divide-y divide-slate-800/60 custom-scrollbar">
                {filteredPickerBranches.map((branch) => {
                  const checked = formBranchIds.includes(branch.id);
                  return (
                    <label
                      key={branch.id}
                      className={`flex items-center justify-between px-3 py-2 cursor-pointer transition-colors ${
                        checked ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleBranchInForm(branch.id)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-cyan-500 accent-cyan-500 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            {branch.code && (
                              <span className="font-mono text-xs font-bold text-cyan-400 tabular-nums">
                                {branch.code}
                              </span>
                            )}
                            <span className="text-sm font-semibold text-white truncate">
                              {branch.name}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 truncate">
                            {branch.location}
                            {branch.manager ? ` · ${branch.manager}` : ''}
                          </p>
                        </div>
                      </div>
                      {checked && (
                        <span className="text-[11px] font-semibold text-cyan-300 shrink-0 ml-2">
                          Selecionada
                        </span>
                      )}
                    </label>
                  );
                })}
                {filteredPickerBranches.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Nenhuma filial encontrada para esta busca.
                  </p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 border-t border-slate-800 bg-slate-900/50 shrink-0 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400 tabular-nums">
              {formBranchIds.length} filial(is) prevista(s) neste quadro
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsFormOpen(false)}
                className="text-slate-400 hover:text-white h-9 px-4 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveBoard}
                className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold h-9 px-5 text-xs"
              >
                {editingBoardId ? 'Salvar Alterações' : 'Criar Quadro de Expedição'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Confirmar Exclusão */}
      <Dialog
        open={!!deleteTargetBoard}
        onOpenChange={(open) => !open && setDeleteTargetBoard(null)}
      >
        <DialogContent className="max-w-md bg-slate-950 border-slate-800 text-slate-100">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white">
              Excluir Quadro de Expedição
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Tem certeza que deseja excluir o quadro{' '}
              <strong className="text-white">{deleteTargetBoard?.name}</strong>? Os pedidos das filiais não serão afetados.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteTargetBoard(null)}
              className="text-slate-400 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!deleteTargetBoard) return;
                deleteDispatchBoard(deleteTargetBoard.id);
                toast.info(`Quadro "${deleteTargetBoard.name}" excluído.`);
                setDeleteTargetBoard(null);
              }}
              className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
            >
              Excluir Quadro
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
