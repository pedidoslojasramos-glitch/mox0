import React, { useMemo, useState, useEffect } from 'react';
import { useRamoxContext } from '../services/RamoxContextComponent';
import { findProductHelper, toValidUUID, formatOrderCode } from '../services/ramoxContext';
import ExportExcelModal from '../components/ExportExcelModal';
import Pagination from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { generateBranchConsumptionPDF } from '../utils/pdfGenerator';
import { Branch, BranchOrder, Product } from '../types';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Search,
  FileDown,
  ArrowUpDown,
  ChevronRight,
  Package,
  Store,
  Calendar,
  TrendingUp,
  Layers,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';

type PeriodPreset = '7d' | '30d' | 'month' | '90d' | 'all' | 'custom';
type StatusScope = 'active' | 'fulfilled' | 'delivered';
type SortOption = 'value_desc' | 'units_desc' | 'orders_desc' | 'name_asc' | 'idle_first';

interface BranchProductConsumption {
  productId: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  totalValue: number;
  ordersCount: number;
  monthlyLimit?: number;
}

interface BranchConsumptionSummary {
  branch: Branch;
  ordersCount: number;
  totalUnits: number;
  totalValue: number;
  avgOrderValue: number;
  distinctProductsCount: number;
  sharePercent: number;
  lastOrderAt: number | null;
  lastOrderLabel: string;
  maxOrderBudget: number;
  budgetUtilizationPercent: number | null;
  topProducts: BranchProductConsumption[];
  orders: BranchOrder[];
}

interface ProductConsumptionSummary {
  productId: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  totalUnits: number;
  totalValue: number;
  branchesCount: number;
  sharePercent: number;
  topBranchName: string;
  topBranchUnits: number;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  picking: 'Em Separação',
  picked: 'Separado',
  invoiced: 'Faturado',
  loading: 'Em Carregamento',
  shipped: 'Enviado',
  delivered: 'Entregue',
  discrepancy: 'Divergência',
};

const PERIOD_LABELS: Record<PeriodPreset, string> = {
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
  month: 'Mês atual',
  '90d': 'Últimos 90 dias',
  all: 'Todo o período',
  custom: 'Período personalizado',
};

const STATUS_LABELS: Record<StatusScope, string> = {
  active: 'Todos ativos (exc. rejeitados)',
  fulfilled: 'Aprovados e enviados',
  delivered: 'Somente entregues',
};

function formatCurrency(val: number): string {
  return `R$ ${val.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function BranchConsumptionModule() {
  const {
    branches,
    branchOrders,
    products,
    branchLimits,
    productClassifications,
    settings,
  } = useRamoxContext();

  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [statusScope, setStatusScope] = useState<StatusScope>('active');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('value_desc');
  const [chartMetric, setChartMetric] = useState<'value' | 'units'>('value');
  const [activeViewTab, setActiveViewTab] = useState<'branches' | 'products'>('branches');

  const [currentBranchPage, setCurrentBranchPage] = useState(1);
  const [currentProductPage, setCurrentProductPage] = useState(1);

  const [detailBranchId, setDetailBranchId] = useState<string | null>(null);

  useEffect(() => {
    setCurrentBranchPage(1);
    setCurrentProductPage(1);
  }, [
    periodPreset,
    customStartDate,
    customEndDate,
    statusScope,
    selectedBranchFilter,
    selectedCategory,
    searchTerm,
    sortBy,
  ]);

  const categories = useMemo(() => {
    const set = new Set<string>(productClassifications || []);
    (products || []).forEach((p) => {
      if (p?.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort();
  }, [productClassifications, products]);

  // Helper to map an order's branchId to canonical registered Branch
  const branchResolver = useMemo(() => {
    const byId = new Map<string, Branch>();
    const byUuid = new Map<string, Branch>();
    const byName = new Map<string, Branch>();

    (branches || []).forEach((b) => {
      if (!b?.id) return;
      byId.set(b.id, b);
      byUuid.set(toValidUUID(b.id), b);
      if (b.name) byName.set(b.name.trim().toLowerCase(), b);
    });

    return (rawBranchId?: string): Branch | undefined => {
      if (!rawBranchId) return undefined;
      const direct = byId.get(rawBranchId);
      if (direct) return direct;
      const byNormUuid = byUuid.get(toValidUUID(rawBranchId));
      if (byNormUuid) return byNormUuid;
      return byName.get(rawBranchId.trim().toLowerCase());
    };
  }, [branches]);

  // Date boundary computation
  const dateBounds = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999
    ).getTime();

    if (periodPreset === 'all') {
      return { startMs: null as number | null, endMs: null as number | null };
    }
    if (periodPreset === '7d') {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      s.setHours(0, 0, 0, 0);
      return { startMs: s.getTime(), endMs: endOfToday };
    }
    if (periodPreset === '30d') {
      const s = new Date(now);
      s.setDate(s.getDate() - 29);
      s.setHours(0, 0, 0, 0);
      return { startMs: s.getTime(), endMs: endOfToday };
    }
    if (periodPreset === '90d') {
      const s = new Date(now);
      s.setDate(s.getDate() - 89);
      s.setHours(0, 0, 0, 0);
      return { startMs: s.getTime(), endMs: endOfToday };
    }
    if (periodPreset === 'month') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      return { startMs: s.getTime(), endMs: endOfToday };
    }
    // custom
    const startMs = customStartDate
      ? new Date(`${customStartDate}T00:00:00`).getTime()
      : null;
    const endMs = customEndDate
      ? new Date(`${customEndDate}T23:59:59.999`).getTime()
      : null;
    return {
      startMs: startMs && !isNaN(startMs) ? startMs : null,
      endMs: endMs && !isNaN(endMs) ? endMs : null,
    };
  }, [periodPreset, customStartDate, customEndDate]);

  // Filter orders by status, date, and branch filter
  const filteredOrders = useMemo(() => {
    const allowedFulfilled = new Set([
      'approved',
      'picking',
      'picked',
      'invoiced',
      'loading',
      'shipped',
      'delivered',
    ]);

    return (branchOrders || []).filter((order) => {
      if (!order || order.status === 'rejected') return false;
      if (statusScope === 'fulfilled' && !allowedFulfilled.has(order.status)) {
        return false;
      }
      if (statusScope === 'delivered' && order.status !== 'delivered') {
        return false;
      }

      const createdMs = order.createdAt ? new Date(order.createdAt).getTime() : NaN;
      if (dateBounds.startMs !== null) {
        if (isNaN(createdMs) || createdMs < dateBounds.startMs) return false;
      }
      if (dateBounds.endMs !== null) {
        if (isNaN(createdMs) || createdMs > dateBounds.endMs) return false;
      }

      if (selectedBranchFilter !== 'all') {
        const resolved = branchResolver(order.branchId);
        const canonicalId = resolved ? resolved.id : order.branchId;
        if (
          canonicalId !== selectedBranchFilter &&
          toValidUUID(canonicalId) !== toValidUUID(selectedBranchFilter)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [branchOrders, statusScope, dateBounds, selectedBranchFilter, branchResolver]);

  // Aggregate consumption across branches, categories, and products
  const analytics = useMemo(() => {
    const branchAggMap = new Map<
      string,
      {
        branch: Branch;
        orders: BranchOrder[];
        totalUnits: number;
        totalValue: number;
        lastOrderAt: number | null;
        productMap: Map<string, BranchProductConsumption>;
      }
    >();

    // Seed all registered branches (or only selected branch when filtered)
    const targetBranches =
      selectedBranchFilter === 'all'
        ? branches || []
        : (branches || []).filter(
            (b) =>
              b.id === selectedBranchFilter ||
              toValidUUID(b.id) === toValidUUID(selectedBranchFilter)
          );

    targetBranches.forEach((b) => {
      branchAggMap.set(b.id, {
        branch: b,
        orders: [],
        totalUnits: 0,
        totalValue: 0,
        lastOrderAt: null,
        productMap: new Map(),
      });
    });

    const globalProductMap = new Map<
      string,
      {
        productId: string;
        code: string;
        name: string;
        category: string;
        unit: string;
        totalUnits: number;
        totalValue: number;
        branchUnitsMap: Map<string, { branchName: string; units: number }>;
      }
    >();

    const categoryMap = new Map<
      string,
      { category: string; units: number; value: number }
    >();

    let networkTotalUnits = 0;
    let networkTotalValue = 0;
    let countedOrdersTotal = 0;

    filteredOrders.forEach((order) => {
      const resolvedBranch = branchResolver(order.branchId);
      const branchId = resolvedBranch?.id || order.branchId || 'sem-filial';
      const branchObj: Branch = resolvedBranch || {
        id: branchId,
        name: `Filial #${String(branchId).slice(0, 8)}`,
        location: 'Unidade não vinculada',
        manager: '-',
      };

      if (!branchAggMap.has(branchId)) {
        branchAggMap.set(branchId, {
          branch: branchObj,
          orders: [],
          totalUnits: 0,
          totalValue: 0,
          lastOrderAt: null,
          productMap: new Map(),
        });
      }

      const branchEntry = branchAggMap.get(branchId)!;
      const limitsForBranch = (branchLimits || []).find(
        (l) =>
          l.branchId === branchId ||
          toValidUUID(l.branchId) === toValidUUID(branchId)
      );

      let orderMatchedUnits = 0;
      let orderMatchedValue = 0;
      const seenProductInOrder = new Set<string>();

      (order.items || []).forEach((item) => {
        const qty = Number(item.quantity) || 0;
        if (qty <= 0) return;

        const product: Product | undefined = findProductHelper(
          products,
          item.productId
        );
        const category = (product?.category || 'Geral').trim();

        if (selectedCategory !== 'all' && category !== selectedCategory) {
          return;
        }

        const canonicalProdId = product?.id || item.productId;
        const prodCode = product?.code || String(item.productId || '-');
        const prodName = product?.name || `Produto #${item.productId}`;
        const prodUnit = product?.unit || 'un';
        const unitPrice = Number(product?.price) || 0;
        const lineValue = qty * unitPrice;

        orderMatchedUnits += qty;
        orderMatchedValue += lineValue;

        // Per-branch product aggregation
        const existingBP = branchEntry.productMap.get(canonicalProdId);
        const monthlyLimit =
          limitsForBranch?.productMonthlyLimits?.[canonicalProdId] ??
          limitsForBranch?.productMonthlyLimits?.[item.productId];

        if (existingBP) {
          existingBP.quantity += qty;
          existingBP.totalValue += lineValue;
          if (!seenProductInOrder.has(canonicalProdId)) {
            existingBP.ordersCount += 1;
          }
        } else {
          branchEntry.productMap.set(canonicalProdId, {
            productId: canonicalProdId,
            code: prodCode,
            name: prodName,
            category,
            unit: prodUnit,
            quantity: qty,
            totalValue: lineValue,
            ordersCount: 1,
            monthlyLimit:
              monthlyLimit !== undefined ? Number(monthlyLimit) : undefined,
          });
        }

        // Global product aggregation
        let gProd = globalProductMap.get(canonicalProdId);
        if (!gProd) {
          gProd = {
            productId: canonicalProdId,
            code: prodCode,
            name: prodName,
            category,
            unit: prodUnit,
            totalUnits: 0,
            totalValue: 0,
            branchUnitsMap: new Map(),
          };
          globalProductMap.set(canonicalProdId, gProd);
        }
        gProd.totalUnits += qty;
        gProd.totalValue += lineValue;
        const bU = gProd.branchUnitsMap.get(branchId) || {
          branchName: branchObj.name,
          units: 0,
        };
        bU.units += qty;
        gProd.branchUnitsMap.set(branchId, bU);

        // Category aggregation
        const catEntry = categoryMap.get(category) || {
          category,
          units: 0,
          value: 0,
        };
        catEntry.units += qty;
        catEntry.value += lineValue;
        categoryMap.set(category, catEntry);

        seenProductInOrder.add(canonicalProdId);
      });

      // Fallback when all categories are selected and order had explicit totalValue without resolved prices
      if (
        selectedCategory === 'all' &&
        orderMatchedValue === 0 &&
        Number(order.totalValue) > 0
      ) {
        orderMatchedValue = Number(order.totalValue) || 0;
      }

      if (selectedCategory === 'all' || orderMatchedUnits > 0) {
        branchEntry.orders.push(order);
        branchEntry.totalUnits += orderMatchedUnits;
        branchEntry.totalValue += orderMatchedValue;
        networkTotalUnits += orderMatchedUnits;
        networkTotalValue += orderMatchedValue;
        countedOrdersTotal += 1;

        const ms = order.createdAt ? new Date(order.createdAt).getTime() : NaN;
        if (!isNaN(ms)) {
          if (
            branchEntry.lastOrderAt === null ||
            ms > branchEntry.lastOrderAt
          ) {
            branchEntry.lastOrderAt = ms;
          }
        }
      }
    });

    const branchSummaries: BranchConsumptionSummary[] = Array.from(
      branchAggMap.values()
    ).map((entry) => {
      const limits = (branchLimits || []).find(
        (l) =>
          l.branchId === entry.branch.id ||
          toValidUUID(l.branchId) === toValidUUID(entry.branch.id)
      );
      const maxBudget = Number(limits?.maxOrderBudget) || 0;
      const ordersCount = entry.orders.length;
      const avgOrderValue =
        ordersCount > 0 ? entry.totalValue / ordersCount : 0;
      const budgetUtilizationPercent =
        maxBudget > 0 && ordersCount > 0
          ? (avgOrderValue / maxBudget) * 100
          : null;

      const topProducts = Array.from(entry.productMap.values()).sort(
        (a, b) => b.totalValue - a.totalValue || b.quantity - a.quantity
      );

      return {
        branch: entry.branch,
        ordersCount,
        totalUnits: entry.totalUnits,
        totalValue: entry.totalValue,
        avgOrderValue,
        distinctProductsCount: topProducts.length,
        sharePercent:
          networkTotalValue > 0
            ? (entry.totalValue / networkTotalValue) * 100
            : networkTotalUnits > 0
              ? (entry.totalUnits / networkTotalUnits) * 100
              : 0,
        lastOrderAt: entry.lastOrderAt,
        lastOrderLabel: entry.lastOrderAt
          ? new Date(entry.lastOrderAt).toLocaleDateString('pt-BR')
          : 'Sem pedidos',
        maxOrderBudget: maxBudget,
        budgetUtilizationPercent,
        topProducts,
        orders: [...entry.orders].sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
      };
    });

    const productSummaries: ProductConsumptionSummary[] = Array.from(
      globalProductMap.values()
    )
      .map((p) => {
        let topBranchName = '-';
        let topBranchUnits = 0;
        p.branchUnitsMap.forEach((v) => {
          if (v.units > topBranchUnits) {
            topBranchUnits = v.units;
            topBranchName = v.branchName;
          }
        });
        return {
          productId: p.productId,
          code: p.code,
          name: p.name,
          category: p.category,
          unit: p.unit,
          totalUnits: p.totalUnits,
          totalValue: p.totalValue,
          branchesCount: p.branchUnitsMap.size,
          sharePercent:
            networkTotalValue > 0
              ? (p.totalValue / networkTotalValue) * 100
              : networkTotalUnits > 0
                ? (p.totalUnits / networkTotalUnits) * 100
                : 0,
          topBranchName,
          topBranchUnits,
        };
      })
      .sort((a, b) => b.totalValue - a.totalValue || b.totalUnits - a.totalUnits);

    const categoryBreakdown = Array.from(categoryMap.values())
      .map((c) => ({
        ...c,
        sharePercent:
          networkTotalValue > 0
            ? (c.value / networkTotalValue) * 100
            : networkTotalUnits > 0
              ? (c.units / networkTotalUnits) * 100
              : 0,
      }))
      .sort((a, b) => b.value - a.value || b.units - a.units);

    const activeBranchesCount = branchSummaries.filter(
      (b) => b.ordersCount > 0
    ).length;
    const idleBranchesCount = Math.max(
      0,
      branchSummaries.length - activeBranchesCount
    );
    const topBranch =
      [...branchSummaries].sort(
        (a, b) => b.totalValue - a.totalValue || b.totalUnits - a.totalUnits
      )[0] || null;

    return {
      branchSummaries,
      productSummaries,
      categoryBreakdown,
      networkTotalUnits,
      networkTotalValue,
      countedOrdersTotal,
      activeBranchesCount,
      idleBranchesCount,
      topBranch,
    };
  }, [
    branches,
    filteredOrders,
    products,
    branchLimits,
    selectedBranchFilter,
    selectedCategory,
    branchResolver,
  ]);

  // Apply search and sort to branch rows
  const displayedBranches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = analytics.branchSummaries.filter((row) => {
      if (!q) return true;
      return (
        row.branch.name.toLowerCase().includes(q) ||
        (row.branch.location || '').toLowerCase().includes(q) ||
        (row.branch.manager || '').toLowerCase().includes(q) ||
        (row.branch.code || '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'units_desc':
          return b.totalUnits - a.totalUnits || b.totalValue - a.totalValue;
        case 'orders_desc':
          return b.ordersCount - a.ordersCount || b.totalValue - a.totalValue;
        case 'name_asc':
          return a.branch.name.localeCompare(b.branch.name, 'pt-BR');
        case 'idle_first':
          return a.ordersCount - b.ordersCount || a.totalValue - b.totalValue;
        case 'value_desc':
        default:
          return b.totalValue - a.totalValue || b.totalUnits - a.totalUnits;
      }
    });
  }, [analytics.branchSummaries, searchTerm, sortBy]);

  // Apply search to product rows
  const displayedProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return analytics.productSummaries.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.topBranchName.toLowerCase().includes(q)
      );
    });
  }, [analytics.productSummaries, searchTerm]);

  const branchChartData = useMemo(() => {
    return [...analytics.branchSummaries]
      .filter((b) => b.totalUnits > 0 || b.totalValue > 0)
      .sort((a, b) =>
        chartMetric === 'value'
          ? b.totalValue - a.totalValue
          : b.totalUnits - a.totalUnits
      )
      .slice(0, 10)
      .map((b) => ({
        name:
          b.branch.name.length > 16
            ? `${b.branch.name.slice(0, 15)}…`
            : b.branch.name,
        fullName: b.branch.name,
        value: Number(b.totalValue.toFixed(2)),
        units: b.totalUnits,
        orders: b.ordersCount,
      }));
  }, [analytics.branchSummaries, chartMetric]);

  const totalBranchPages = Math.max(1, Math.ceil(displayedBranches.length / 15));
  const safeBranchPage = Math.min(currentBranchPage, totalBranchPages);
  const paginatedBranches = displayedBranches.slice(
    (safeBranchPage - 1) * 15,
    safeBranchPage * 15
  );

  const totalProductPages = Math.max(1, Math.ceil(displayedProducts.length / 15));
  const safeProductPage = Math.min(currentProductPage, totalProductPages);
  const paginatedProducts = displayedProducts.slice(
    (safeProductPage - 1) * 15,
    safeProductPage * 15
  );

  const activeBranchDetail = useMemo(() => {
    if (!detailBranchId) return null;
    return (
      analytics.branchSummaries.find((b) => b.branch.id === detailBranchId) ||
      null
    );
  }, [detailBranchId, analytics.branchSummaries]);

  const handleDownloadConsumptionPDF = () => {
    try {
      const pdfRows = displayedBranches.map((r) => ({
        branchName: r.branch.name,
        location: r.branch.location || '-',
        ordersCount: r.ordersCount,
        totalUnits: r.totalUnits,
        distinctProducts: r.distinctProductsCount,
        totalValue: r.totalValue,
        sharePercent: r.sharePercent,
        lastOrderDateLabel: r.lastOrderLabel,
      }));
      generateBranchConsumptionPDF(
        pdfRows,
        PERIOD_LABELS[periodPreset],
        STATUS_LABELS[statusScope],
        analytics.networkTotalValue,
        analytics.networkTotalUnits,
        settings?.companyLogo
      );
      toast.success('Relatório de consumo das filiais em PDF gerado com sucesso!');
    } catch (err: any) {
      toast.error(
        `Erro ao gerar PDF de consumo: ${err?.message || 'Tente novamente.'}`
      );
    }
  };

  const resetFilters = () => {
    setPeriodPreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setStatusScope('active');
    setSelectedBranchFilter('all');
    setSelectedCategory('all');
    setSearchTerm('');
    setSortBy('value_desc');
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-3xl font-bold text-white tracking-tight text-balance">
            Consumo das Filiais
          </h2>
          <p className="text-sm text-slate-400">
            Acompanhe volume, valor consumido, frequência de pedidos e itens mais solicitados por unidade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <ExportExcelModal
            title={
              activeViewTab === 'branches'
                ? 'Exportar Consumo por Filial'
                : 'Exportar Consumo por Produto'
            }
            description="Baixe os dados filtrados de consumo das filiais em planilha Excel."
            data={
              activeViewTab === 'branches'
                ? displayedBranches.map((r) => ({
                    Filial: r.branch.name,
                    Localizacao: r.branch.location || '-',
                    Gerente: r.branch.manager || '-',
                    Pedidos: r.ordersCount,
                    SKUsDistintos: r.distinctProductsCount,
                    UnidadesConsumidas: r.totalUnits,
                    ValorConsumido: Number(r.totalValue.toFixed(2)),
                    TicketMedio: Number(r.avgOrderValue.toFixed(2)),
                    ParticipacaoRedePct: Number(r.sharePercent.toFixed(2)),
                    UltimoPedido: r.lastOrderLabel,
                  }))
                : displayedProducts.map((p) => ({
                    Codigo: p.code,
                    Produto: p.name,
                    Categoria: p.category,
                    Unidade: p.unit,
                    FiliaisConsumidoras: p.branchesCount,
                    QuantidadeTotal: p.totalUnits,
                    ValorTotal: Number(p.totalValue.toFixed(2)),
                    ParticipacaoPct: Number(p.sharePercent.toFixed(2)),
                    FilialMaiorConsumo: p.topBranchName,
                  }))
            }
            defaultFilename={
              activeViewTab === 'branches'
                ? 'consumo_por_filial'
                : 'consumo_por_produto'
            }
            sheetName={
              activeViewTab === 'branches'
                ? 'ConsumoFiliais'
                : 'ConsumoProdutos'
            }
            triggerText="Exportar Excel"
            className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white h-10 px-4 whitespace-nowrap shrink-0"
          />

          <Button
            type="button"
            onClick={handleDownloadConsumptionPDF}
            className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs h-10 px-4 rounded-lg whitespace-nowrap shrink-0"
          >
            <FileDown size={16} className="mr-1.5" />
            Gerar PDF Consumo
          </Button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented Period Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg w-fit">
            {(
              [
                { key: '7d', label: '7 dias' },
                { key: '30d', label: '30 dias' },
                { key: 'month', label: 'Mês atual' },
                { key: '90d', label: '90 dias' },
                { key: 'all', label: 'Todo período' },
                { key: 'custom', label: 'Personalizado' },
              ] as { key: PeriodPreset; label: string }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriodPreset(opt.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  periodPreset === opt.key
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Segmented Status Scope */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg w-fit">
            {(
              [
                { key: 'active', label: 'Todos Ativos' },
                { key: 'fulfilled', label: 'Aprovados / Enviados' },
                { key: 'delivered', label: 'Entregues' },
              ] as { key: StatusScope; label: string }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setStatusScope(opt.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusScope === opt.key
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {periodPreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Calendar size={14} className="text-cyan-400" />
              <span>Intervalo:</span>
            </div>
            <Input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="w-40 h-9 bg-slate-950 border-slate-700 text-white text-xs"
            />
            <span className="text-xs text-slate-500">até</span>
            <Input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="w-40 h-9 bg-slate-950 border-slate-700 text-white text-xs"
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 border-t border-slate-800/80">
          <div className="md:col-span-4 relative">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                activeViewTab === 'branches'
                  ? 'Buscar filial, cidade ou gerente...'
                  : 'Buscar produto, código ou categoria...'
              }
              className="pl-9 h-10 bg-slate-950 border-slate-800 text-white text-sm"
            />
          </div>

          <div className="md:col-span-4">
            <SearchableSelect
              value={selectedBranchFilter}
              onChange={(v) => setSelectedBranchFilter(v || 'all')}
              placeholder="Filtrar por filial..."
              searchPlaceholder="Digite o nome da filial..."
              className="[&_button]:bg-slate-950 [&_button]:border-slate-800 [&_button]:text-slate-200 [&_button]:h-10"
              options={[
                { value: 'all', label: `Todas as Filiais (${branches.length})` },
                ...branches.map((b) => ({
                  value: b.id,
                  label: b.name,
                  code: b.code,
                  sublabel: b.location,
                })),
              ]}
            />
          </div>

          <div className="md:col-span-2">
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="h-10 bg-slate-950 border-slate-800 text-slate-200 text-sm">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent className="bg-slate-900 border-slate-800 text-slate-100">
                <SelectItem value="all">Todas categorias</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2">
            <Select
              value={sortBy}
              onValueChange={(v) => setSortBy(v as SortOption)}
            >
              <SelectTrigger className="h-10 bg-slate-950 border-slate-800 text-slate-200 text-sm">
                <ArrowUpDown size={14} className="mr-1.5 text-slate-400 shrink-0" />
                <SelectValue placeholder="Ordenar" />
              </SelectTrigger>
              <SelectContent className="bg-slate-900 border-slate-800 text-slate-100">
                <SelectItem value="value_desc">Maior Valor (R$)</SelectItem>
                <SelectItem value="units_desc">Maior Quantidade</SelectItem>
                <SelectItem value="orders_desc">Mais Pedidos</SelectItem>
                <SelectItem value="name_asc">Nome (A–Z)</SelectItem>
                <SelectItem value="idle_first">Sem Consumo Primeiro</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">
            Valor Total Consumido
          </span>
          <div className="text-2xl font-bold text-white font-mono tabular-nums">
            {formatCurrency(analytics.networkTotalValue)}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {analytics.countedOrdersTotal} pedido(s)
            <span aria-hidden="true" className="mx-1.5">·</span>
            Ticket médio{' '}
            {formatCurrency(
              analytics.countedOrdersTotal > 0
                ? analytics.networkTotalValue / analytics.countedOrdersTotal
                : 0
            )}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">
            Volume de Unidades
          </span>
          <div className="text-2xl font-bold text-cyan-400 font-mono tabular-nums">
            {analytics.networkTotalUnits.toLocaleString('pt-BR')} un
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {analytics.productSummaries.length} SKU(s) distintos solicitados
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">
            Filiais com Consumo
          </span>
          <div className="text-2xl font-bold text-emerald-400 font-mono tabular-nums">
            {analytics.activeBranchesCount}{' '}
            <span className="text-base font-normal text-slate-500">
              / {analytics.branchSummaries.length}
            </span>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {analytics.idleBranchesCount === 0
              ? 'Todas as unidades ativas no filtro'
              : `${analytics.idleBranchesCount} filial(is) sem pedidos no período`}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">
            Maior Consumo no Período
          </span>
          <div
            className="text-xl font-bold text-white truncate"
            title={analytics.topBranch?.branch.name || '-'}
          >
            {analytics.topBranch && analytics.topBranch.ordersCount > 0
              ? analytics.topBranch.branch.name
              : 'Sem registros'}
          </div>
          <div className="text-xs text-slate-400 tabular-nums">
            {analytics.topBranch && analytics.topBranch.ordersCount > 0 ? (
              <>
                <span className="text-amber-400 font-mono font-semibold">
                  {formatCurrency(analytics.topBranch.totalValue)}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                <span>{analytics.topBranch.sharePercent.toFixed(1)}% da rede</span>
              </>
            ) : (
              'Aguardando movimentação'
            )}
          </div>
        </div>
      </div>

      {/* Charts Row: Top Branches Bar Chart + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <TrendingUp size={17} className="text-cyan-400" />
                Ranking de Consumo por Filial (Top 10)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Comparativo direto entre as unidades que mais consomem
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg w-fit shrink-0">
              <button
                type="button"
                onClick={() => setChartMetric('value')}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  chartMetric === 'value'
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Valor (R$)
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('units')}
                className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  chartMetric === 'units'
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Unidades
              </button>
            </div>
          </div>

          {branchChartData.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={branchChartData}
                  margin={{ top: 8, right: 12, left: 4, bottom: 20 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#1e293b"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={52}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(v) =>
                      chartMetric === 'value'
                        ? `R$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`
                        : String(v)
                    }
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs shadow-xl">
                          <p className="font-bold text-white mb-1">{d.fullName}</p>
                          <p className="text-cyan-400 font-mono tabular-nums">
                            Valor: {formatCurrency(d.value)}
                          </p>
                          <p className="text-slate-300 font-mono tabular-nums">
                            Volume: {d.units.toLocaleString('pt-BR')} un · {d.orders} ped.
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey={chartMetric === 'value' ? 'value' : 'units'}
                    fill="#06b6d4"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Store size={32} className="text-slate-700" />
              <p className="text-sm">Nenhum dado de consumo para o gráfico neste filtro.</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Layers size={17} className="text-amber-400" />
              Consumo por Classificação
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Distribuição dos gastos e itens por categoria de produto
            </p>
          </div>

          {analytics.categoryBreakdown.length > 0 ? (
            <div className="space-y-3.5 flex-1 overflow-y-auto pr-1 max-h-72">
              {analytics.categoryBreakdown.map((cat) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-200 truncate">
                      {cat.category}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <span className="text-slate-400">
                        {cat.units.toLocaleString('pt-BR')} un
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-white font-semibold">
                        {formatCurrency(cat.value)}
                      </span>
                      <span className="text-cyan-400 w-12 text-right">
                        {cat.sharePercent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800/80">
                    <div
                      className="h-full bg-cyan-500 rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(2, Math.min(100, cat.sharePercent))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-2 min-h-[220px]">
              <Package size={32} className="text-slate-700" />
              <p className="text-sm">Nenhuma categoria movimentada no período.</p>
            </div>
          )}
        </div>
      </div>

      {/* Main Tabbed Breakdown: By Branch & By Product */}
      <Tabs
        value={activeViewTab}
        onValueChange={(v) => setActiveViewTab(v as 'branches' | 'products')}
        className="w-full"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <TabsList className="bg-slate-900 border border-slate-800 p-1 rounded-lg w-fit">
            <TabsTrigger
              value="branches"
              className="rounded-md px-4 py-2 text-xs font-semibold data-[state=active]:bg-cyan-500 data-[state=active]:text-slate-950 data-[state=active]:font-bold flex items-center gap-2 whitespace-nowrap"
            >
              <Store size={15} />
              Por Filial ({displayedBranches.length})
            </TabsTrigger>
            <TabsTrigger
              value="products"
              className="rounded-md px-4 py-2 text-xs font-semibold data-[state=active]:bg-cyan-500 data-[state=active]:text-slate-950 data-[state=active]:font-bold flex items-center gap-2 whitespace-nowrap"
            >
              <Package size={15} />
              Por Produto ({displayedProducts.length})
            </TabsTrigger>
          </TabsList>

          {(periodPreset !== 'all' ||
            statusScope !== 'active' ||
            selectedBranchFilter !== 'all' ||
            selectedCategory !== 'all' ||
            searchTerm) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="text-xs text-slate-400 hover:text-white w-fit"
            >
              <X size={14} className="mr-1" /> Limpar filtros
            </Button>
          )}
        </div>

        {/* Tab 1: Branch Consumption Table */}
        <TabsContent value="branches">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-800 hover:bg-transparent">
                    <TableHead className="text-slate-400 font-semibold text-xs pl-5 w-10">
                      #
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs">
                      Filial
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Pedidos
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      SKUs
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Unidades
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Valor Consumido
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      % Rede
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Ticket / Teto Pedido
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-center">
                      Último Pedido
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right pr-5">
                      Detalhes
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedBranches.map((row, idx) => {
                    const rank = (safeBranchPage - 1) * 15 + idx + 1;
                    const overBudget =
                      row.budgetUtilizationPercent !== null &&
                      row.budgetUtilizationPercent > 100;
                    return (
                      <TableRow
                        key={row.branch.id}
                        onClick={() => setDetailBranchId(row.branch.id)}
                        className="border-slate-800/80 hover:bg-slate-800/40 transition-colors cursor-pointer"
                      >
                        <TableCell className="pl-5 py-3 text-xs font-mono tabular-nums text-slate-500">
                          {rank}
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="font-semibold text-white text-sm">
                            {row.branch.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.branch.location || 'Sem endereço'}
                            {row.branch.manager ? (
                              <>
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                <span>{row.branch.manager}</span>
                              </>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm text-slate-200">
                          {row.ordersCount}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm text-slate-400">
                          {row.distinctProductsCount}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm font-semibold text-cyan-400">
                          {row.totalUnits.toLocaleString('pt-BR')}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm font-bold text-white">
                          {formatCurrency(row.totalValue)}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-xs text-slate-300">
                          {row.sharePercent.toFixed(1)}%
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-xs">
                          <div className="text-slate-200">
                            {formatCurrency(row.avgOrderValue)}
                          </div>
                          <div
                            className={
                              overBudget ? 'text-rose-400' : 'text-slate-500'
                            }
                          >
                            {row.maxOrderBudget > 0
                              ? `Teto ${formatCurrency(row.maxOrderBudget)}`
                              : 'Sem teto'}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-center text-xs font-mono tabular-nums text-slate-400">
                          {row.lastOrderLabel}
                        </TableCell>
                        <TableCell className="py-3 pr-5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailBranchId(row.branch.id);
                            }}
                            className="text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10 text-xs font-semibold gap-1 h-8 whitespace-nowrap"
                          >
                            Detalhar <ChevronRight size={14} />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {displayedBranches.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center py-14 text-slate-400"
                      >
                        <div className="flex flex-col items-center gap-3">
                          <Store size={32} className="text-slate-700" />
                          <p className="text-sm font-medium text-slate-300">
                            Nenhuma filial encontrada para os filtros aplicados.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={resetFilters}
                            className="border-slate-700 text-slate-200 hover:bg-slate-800 text-xs"
                          >
                            Restaurar Filtros
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <div className="px-4 pb-3">
              <Pagination
                currentPage={safeBranchPage}
                totalPages={totalBranchPages}
                onPageChange={setCurrentBranchPage}
                totalItems={displayedBranches.length}
                itemsPerPage={15}
              />
            </div>
          </div>
        </TabsContent>

        {/* Tab 2: Product Consumption Table */}
        <TabsContent value="products">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-slate-800 hover:bg-transparent">
                    <TableHead className="text-slate-400 font-semibold text-xs pl-5 w-10">
                      #
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs">
                      Produto
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs">
                      Classificação
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Filiais
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Qtd Consumida
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      Valor Total
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs text-right">
                      % Consumo
                    </TableHead>
                    <TableHead className="text-slate-400 font-semibold text-xs pr-5">
                      Filial que mais consumiu
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedProducts.map((prod, idx) => {
                    const rank = (safeProductPage - 1) * 15 + idx + 1;
                    return (
                      <TableRow
                        key={prod.productId}
                        className="border-slate-800/80 hover:bg-slate-800/40 transition-colors"
                      >
                        <TableCell className="pl-5 py-3 text-xs font-mono tabular-nums text-slate-500">
                          {rank}
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="font-semibold text-white text-sm">
                            {prod.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {prod.code}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-xs text-slate-300">
                          {prod.category}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm text-slate-300">
                          {prod.branchesCount}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm font-semibold text-cyan-400">
                          {prod.totalUnits.toLocaleString('pt-BR')} {prod.unit}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-sm font-bold text-white">
                          {formatCurrency(prod.totalValue)}
                        </TableCell>
                        <TableCell className="py-3 text-right font-mono tabular-nums text-xs text-slate-300">
                          {prod.sharePercent.toFixed(1)}%
                        </TableCell>
                        <TableCell className="py-3 pr-5 text-xs text-slate-200">
                          <span className="font-medium">{prod.topBranchName}</span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {prod.topBranchUnits.toLocaleString('pt-BR')} {prod.unit}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {displayedProducts.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="text-center py-14 text-slate-400"
                      >
                        <div className="flex flex-col items-center gap-3">
                          <Package size={32} className="text-slate-700" />
                          <p className="text-sm font-medium text-slate-300">
                            Nenhum produto consumido encontrado neste período.
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <div className="px-4 pb-3">
              <Pagination
                currentPage={safeProductPage}
                totalPages={totalProductPages}
                onPageChange={setCurrentProductPage}
                totalItems={displayedProducts.length}
                itemsPerPage={15}
              />
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Branch Detail Drilldown Modal */}
      <Dialog
        open={Boolean(activeBranchDetail)}
        onOpenChange={(open) => {
          if (!open) setDetailBranchId(null);
        }}
      >
        <DialogContent className="sm:max-w-[920px] max-h-[88vh] flex flex-col bg-slate-900 border-slate-800 text-slate-100">
          {activeBranchDetail && (
            <>
              <DialogHeader className="border-b border-slate-800 pb-4">
                <DialogTitle className="text-xl font-bold text-white flex items-center gap-2">
                  <Store size={20} className="text-cyan-400" />
                  {activeBranchDetail.branch.name}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-400">
                  {activeBranchDetail.branch.location || 'Localização não informada'}
                  {activeBranchDetail.branch.manager
                    ? ` · Gerente: ${activeBranchDetail.branch.manager}`
                    : ''}
                  {` · ${PERIOD_LABELS[periodPreset]} · ${STATUS_LABELS[statusScope]}`}
                </DialogDescription>
              </DialogHeader>

              <div className="overflow-y-auto flex-1 space-y-6 py-4 pr-1">
                {/* Summary Strip inside Modal */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5">
                    <p className="text-[11px] text-slate-400">Valor Consumido</p>
                    <p className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                      {formatCurrency(activeBranchDetail.totalValue)}
                    </p>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5">
                    <p className="text-[11px] text-slate-400">Unidades</p>
                    <p className="text-lg font-bold text-cyan-400 font-mono tabular-nums mt-1">
                      {activeBranchDetail.totalUnits.toLocaleString('pt-BR')} un
                    </p>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5">
                    <p className="text-[11px] text-slate-400">Pedidos / Média</p>
                    <p className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-1">
                      {activeBranchDetail.ordersCount}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        ({formatCurrency(activeBranchDetail.avgOrderValue)})
                      </span>
                    </p>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5">
                    <p className="text-[11px] text-slate-400">Participação na Rede</p>
                    <p className="text-lg font-bold text-amber-400 font-mono tabular-nums mt-1">
                      {activeBranchDetail.sharePercent.toFixed(1)}%
                    </p>
                  </div>
                </div>

                {/* Top Consumed Products by this Branch */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-white">
                    Itens Consumidos pela Filial ({activeBranchDetail.topProducts.length})
                  </h4>
                  <div className="border border-slate-800 rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-slate-800 bg-slate-950/70 hover:bg-slate-950/70">
                          <TableHead className="text-xs text-slate-400">Produto</TableHead>
                          <TableHead className="text-xs text-slate-400">Categoria</TableHead>
                          <TableHead className="text-xs text-slate-400 text-right">
                            Qtd Total
                          </TableHead>
                          <TableHead className="text-xs text-slate-400 text-right">
                            Cota Mensal
                          </TableHead>
                          <TableHead className="text-xs text-slate-400 text-right">
                            Valor Total
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeBranchDetail.topProducts.map((item) => {
                          const overQuota =
                            item.monthlyLimit !== undefined &&
                            item.monthlyLimit > 0 &&
                            item.quantity > item.monthlyLimit;
                          return (
                            <TableRow
                              key={item.productId}
                              className="border-slate-800/70 hover:bg-slate-800/30"
                            >
                              <TableCell className="py-2.5">
                                <div className="font-medium text-white text-xs">
                                  {item.name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  {item.code}
                                </div>
                              </TableCell>
                              <TableCell className="py-2.5 text-xs text-slate-400">
                                {item.category}
                              </TableCell>
                              <TableCell className="py-2.5 text-right font-mono tabular-nums text-xs font-semibold text-cyan-400">
                                {item.quantity.toLocaleString('pt-BR')} {item.unit}
                              </TableCell>
                              <TableCell
                                className={`py-2.5 text-right font-mono tabular-nums text-xs ${
                                  overQuota ? 'text-rose-400 font-semibold' : 'text-slate-400'
                                }`}
                              >
                                {item.monthlyLimit && item.monthlyLimit > 0
                                  ? `${item.monthlyLimit} ${item.unit}`
                                  : 'Livre'}
                              </TableCell>
                              <TableCell className="py-2.5 text-right font-mono tabular-nums text-xs font-bold text-white">
                                {formatCurrency(item.totalValue)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        {activeBranchDetail.topProducts.length === 0 && (
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              className="text-center py-6 text-xs text-slate-500"
                            >
                              Nenhum item consumido por esta filial no período selecionado.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Orders History inside Modal */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-white">
                    Pedidos no Período ({activeBranchDetail.orders.length})
                  </h4>
                  <div className="border border-slate-800 rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-slate-800 bg-slate-950/70 hover:bg-slate-950/70">
                          <TableHead className="text-xs text-slate-400">Pedido</TableHead>
                          <TableHead className="text-xs text-slate-400">Data</TableHead>
                          <TableHead className="text-xs text-slate-400">Status</TableHead>
                          <TableHead className="text-xs text-slate-400 text-right">
                            Unidades
                          </TableHead>
                          <TableHead className="text-xs text-slate-400 text-right">
                            Valor
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeBranchDetail.orders.slice(0, 30).map((ord) => {
                          const units = (ord.items || []).reduce(
                            (acc, i) => acc + (Number(i.quantity) || 0),
                            0
                          );
                          return (
                            <TableRow
                              key={ord.id}
                              className="border-slate-800/70 hover:bg-slate-800/30"
                            >
                              <TableCell className="py-2 font-mono text-xs text-cyan-400">
                                #{formatOrderCode(ord)}
                              </TableCell>
                              <TableCell className="py-2 text-xs font-mono tabular-nums text-slate-300">
                                {ord.createdAt
                                  ? new Date(ord.createdAt).toLocaleDateString('pt-BR')
                                  : '-'}
                              </TableCell>
                              <TableCell className="py-2 text-xs text-slate-300">
                                {ORDER_STATUS_LABELS[ord.status] || ord.status}
                              </TableCell>
                              <TableCell className="py-2 text-right font-mono tabular-nums text-xs text-slate-200">
                                {units.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="py-2 text-right font-mono tabular-nums text-xs font-semibold text-white">
                                {formatCurrency(Number(ord.totalValue) || 0)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        {activeBranchDetail.orders.length === 0 && (
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              className="text-center py-6 text-xs text-slate-500"
                            >
                              Nenhum pedido registrado no período.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
