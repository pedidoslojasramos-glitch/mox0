import React, { useState } from 'react';
import { useRamoxContext } from '../services/RamoxContextComponent';
import { mockDb } from '../services/mockDb';
import ExportExcelModal from '../components/ExportExcelModal';
import ImportExcelModal from '../components/ImportExcelModal';
import { SearchableSelect } from '../components/SearchableSelect';
import { User } from '../types';
import { 
  Settings as SettingsIcon, 
  UserPlus, 
  Image as ImageIcon,
  Users,
  Shield,
  Building,
  Download,
  Play,
  Eye,
  EyeOff,
  Tag,
  Trash2,
  Database,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Terminal,
  Pencil,
  Check,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { LOJAS_RAMOS_LOGOS, DEFAULT_LOJAS_RAMOS_LOGO } from '../utils/lojasRamosLogos';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription, 
  DialogFooter 
} from '@/components/ui/dialog';
import { 
  getSupabaseConfig, 
  saveSupabaseConfig, 
  getSupabase, 
  isSupabaseConfigured 
} from '../lib/supabase';
import { toValidUUID } from '../services/ramoxContext';
import Pagination from '../components/Pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export default function SettingsModule() {
  const { 
    users, 
    addUser, 
    updateUser,
    deleteUser,
    settings, 
    updateSettings, 
    branches, 
    addBranch,
    deleteBranch,
    productClassifications,
    addProductClassification,
    deleteProductClassification,
    refreshData,
    products,
    suppliers,
    branchOrders,
    purchaseOrders
  } = useRamoxContext();
  
  const [newClassification, setNewClassification] = useState('');
  const [currentUsersPage, setCurrentUsersPage] = useState(1);
  const [currentBranchesPage, setCurrentBranchesPage] = useState(1);
  const [currentClassificationsPage, setCurrentClassificationsPage] = useState(1);

  const totalBranchesPages = Math.max(1, Math.ceil(branches.length / 15));
  const safeBranchesPage = Math.min(currentBranchesPage, totalBranchesPages);
  const paginatedUsers = users.slice((currentUsersPage - 1) * 15, currentUsersPage * 15);
  const paginatedBranches = branches.slice((safeBranchesPage - 1) * 15, safeBranchesPage * 15);
  const paginatedClassifications = (productClassifications || []).slice((currentClassificationsPage - 1) * 15, currentClassificationsPage * 15);
  const initialSupabaseConfig = getSupabaseConfig();
  const [supabaseUrlInput, setSupabaseUrlInput] = useState(initialSupabaseConfig.url);
  const [supabaseKeyInput, setSupabaseKeyInput] = useState(initialSupabaseConfig.key);
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [isSavingBranch, setIsSavingBranch] = useState(false);
  const [isRefreshingBranches, setIsRefreshingBranches] = useState(false);

  const [stripBase64OnSync, setStripBase64OnSync] = useState(true);

  const handleExportFullBackupJson = () => {
    try {
      const backupData = {
        exportedAt: new Date().toISOString(),
        branches,
        suppliers,
        products: products.map(p => ({
          ...p,
          image: stripBase64OnSync ? '' : p.image
        })),
        users,
        branchOrders,
        purchaseOrders,
        productClassifications,
        settings
      };
      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `backup_completo_ramox_lojas_ramos_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Backup completo (JSON) baixado com sucesso!');
    } catch (e: any) {
      toast.error('Erro ao exportar backup: ' + (e?.message || ''));
    }
  };

  const handleSaveSupabaseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supabaseKeyInput && (supabaseKeyInput.startsWith('sb_secret_') || supabaseKeyInput.includes('service_role'))) {
      toast.error('Chaves secretas (sb_secret_) não podem ser usadas no navegador! Substitua pela Chave Publishable (sb_publishable_). Usando a chave publishable padrão.');
      const pubKey = 'sb_publishable_JRZTn4DC13sU9c4e9uqKhg_M4H1rnoS';
      setSupabaseKeyInput(pubKey);
      saveSupabaseConfig(supabaseUrlInput, pubKey);
      await refreshData({ force: true });
      return;
    }
    saveSupabaseConfig(supabaseUrlInput, supabaseKeyInput);
    await refreshData({ force: true });
    toast.success('Credenciais do Supabase salvas e dados recarregados do banco!');
  };

  const handleTestSupabaseConnection = async () => {
    if (supabaseUrlInput || supabaseKeyInput) {
      saveSupabaseConfig(supabaseUrlInput, supabaseKeyInput);
    }
    const client = getSupabase();
    if (!client) {
      toast.error('Informe a URL e a Chave de API do Supabase e clique em Salvar primeiro.');
      return;
    }
    try {
      const results = await Promise.all([
        client.from('branches').select('id').limit(1),
        client.from('suppliers').select('id').limit(1),
        client.from('products').select('id').limit(1),
        client.from('users').select('id').limit(1),
        client.from('branch_orders').select('id').limit(1),
        client.from('purchase_orders').select('id').limit(1)
      ]);

      const tableNames = ['branches', 'suppliers', 'products', 'users', 'branch_orders', 'purchase_orders'];
      const errors: string[] = [];

      results.forEach((res, i) => {
        if (res.error) {
          errors.push(`${tableNames[i]}: ${res.error.message}`);
        }
      });

      if (errors.length === 0) {
        toast.success('Conexão e tabelas do Supabase verificadas com sucesso! Todas as tabelas estão acessíveis.');
      } else {
        const isQuota = errors.some(e => e.includes('exceed_egress_quota') || e.includes('spend caps') || e.includes('restricted due to the following violations'));
        if (isQuota) {
          toast.error('O projeto Supabase atingiu o limite de transferência de dados mensal (exceed_egress_quota). O banco de dados e os produtos NÃO foram apagados e estão intactos. Para reativar o acesso em nuvem, acesse o painel do Supabase para desativar o Spend Cap/fazer upgrade, ou cadastre um novo projeto.', { duration: 10000 });
        } else {
          toast.warning(`Conexão efetuada, mas algumas tabelas apresentaram erro:\n${errors.join('\n')}\nExecute o script SQL fornecido no painel do Supabase.`);
        }
      }
    } catch (err: any) {
      toast.error(`Erro ao conectar: ${err.message || 'Verifique as credenciais.'}`);
    }
  };

  const handleSyncToSupabase = async () => {
    if (supabaseUrlInput || supabaseKeyInput) {
      saveSupabaseConfig(supabaseUrlInput, supabaseKeyInput);
    }
    const client = getSupabase();
    if (!client) {
      toast.error('Supabase não configurado. Insira a URL e a Chave antes de sincronizar.');
      return;
    }

    setIsSyncingSupabase(true);
    const syncErrors: string[] = [];

    try {
      // 1. Sync Branches
      if (branches.length > 0) {
        const payload = branches.map(b => ({
          id: toValidUUID(b.id),
          name: b.name,
          location: b.location || '',
          manager: b.manager || ''
        }));
        const { error } = await client.from('branches').upsert(payload);
        if (error) syncErrors.push(`Filiais: ${error.message}`);
      }

      // 2. Sync Suppliers
      if (suppliers && suppliers.length > 0) {
        const payload = suppliers.map(s => ({
          id: toValidUUID(s.id),
          name: s.name,
          code: s.code,
          cnpj: s.cnpj || '',
          contact: s.contact || ''
        }));
        const { error } = await client.from('suppliers').upsert(payload);
        if (error) syncErrors.push(`Fornecedores: ${error.message}`);
      }

      // 3. Sync Products (ultra-lightweight without photos)
      if (products && products.length > 0) {
        const payload = products.map(p => ({
          id: toValidUUID(p.id),
          name: p.name,
          code: p.code,
          category: p.category,
          unit: p.unit,
          price: p.price,
          current_stock: p.currentStock,
          min_stock: p.minStock,
          image: stripBase64OnSync ? '' : (p.image || '')
        }));
        const { error } = await client.from('products').upsert(payload);
        if (error) syncErrors.push(`Produtos: ${error.message}`);
      }

      // 4. Sync Users (including password and roles)
      if (users && users.length > 0) {
        let userErrCount = 0;
        for (const u of users) {
          const targetBranch = branches.find(b => 
            b.id === u.branchId || 
            toValidUUID(b.id) === toValidUUID(u.branchId) || 
            b.name.toLowerCase().trim() === (u.branchId || '').toLowerCase().trim()
          );
          const resolvedBranchId = targetBranch ? toValidUUID(targetBranch.id) : null;

          const userRow = {
            id: toValidUUID(u.id),
            name: u.name,
            email: u.email,
            role: u.role,
            password: u.password ? String(u.password).trim() : '123456',
            branch_id: resolvedBranchId
          };

          let { error } = await client.from('users').upsert(userRow, { onConflict: 'email' });
          if (error) {
            let rowToTry = { ...userRow };
            if (error.message.includes('password')) delete (rowToTry as any).password;
            if (error.code === '23503' || error.message.includes('foreign key')) rowToTry.branch_id = null;
            let res2 = await client.from('users').upsert(rowToTry, { onConflict: 'email' });
            if (res2.error && (res2.error.code === '23503' || res2.error.message.includes('foreign key') || res2.error.message.includes('password'))) {
              rowToTry.branch_id = null;
              delete (rowToTry as any).password;
              const res3 = await client.from('users').upsert(rowToTry, { onConflict: 'email' });
              if (res3.error) userErrCount++;
            }
          }
        }
        if (userErrCount > 0) syncErrors.push(`Usuários: ${userErrCount} não puderam ser sincronizados`);
      }

      // 5. Sync Branch Orders
      if (branchOrders && branchOrders.length > 0) {
        const payload = branchOrders.map(o => ({
          id: toValidUUID(o.id),
          branch_id: toValidUUID(o.branchId),
          status: o.status,
          total_value: o.totalValue || 0,
          items: o.items,
          approved_by: o.approvedBy || null,
          approved_at: o.approvedAt || null,
          created_at: o.createdAt
        }));
        const { error } = await client.from('branch_orders').upsert(payload);
        if (error) syncErrors.push(`Pedidos de Filial: ${error.message}`);
      }

      // 6. Sync Purchase Orders
      if (purchaseOrders && purchaseOrders.length > 0) {
        const payload = purchaseOrders.map(po => ({
          id: toValidUUID(po.id),
          supplier_id: toValidUUID(po.supplierId),
          status: po.status,
          total_value: po.totalValue || 0,
          items: po.items,
          created_at: po.createdAt
        }));
        const { error } = await client.from('purchase_orders').upsert(payload);
        if (error) syncErrors.push(`Pedidos de Compra: ${error.message}`);
      }

      if (syncErrors.length === 0) {
        toast.success('Todos os dados locais (Filiais, Fornecedores, Produtos, Usuários, Pedidos de Filial e Pedidos de Compra) foram sincronizados com sucesso no Supabase!');
      } else {
        toast.warning(`Sincronização concluída com avisos:\n${syncErrors.join('\n')}`);
      }
    } catch (err: any) {
      toast.error(`Erro ao sincronizar com Supabase: ${err.message || 'Erro desconhecido'}`);
    } finally {
      setIsSyncingSupabase(false);
    }
  };

  const handleCopySQLScript = () => {
    const sql = `-- SUPABASE SCHEMA SCRIPT FOR LOJAS RAMOS / RAMOX LOGÍSTICA
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('admin', 'branch', 'logistics');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE po_status AS ENUM ('pending', 'approved', 'checked', 'received');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE order_status AS ENUM (
      'pending', 'approved', 'rejected', 'picking',
      'picked', 'invoiced', 'loading', 'shipped', 'delivered', 'discrepancy'
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE inventory_count_status AS ENUM ('pending', 'completed');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location TEXT,
  manager TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  cnpj TEXT,
  contact TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT DEFAULT '123',
  role user_role NOT NULL DEFAULT 'branch',
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password TEXT DEFAULT '123';

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  unit TEXT NOT NULL DEFAULT 'un',
  price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  current_stock INT NOT NULL DEFAULT 0,
  min_stock INT NOT NULL DEFAULT 0,
  image TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.branch_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID UNIQUE NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  max_order_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  product_monthly_limits JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.branch_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT UNIQUE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  status order_status NOT NULL DEFAULT 'pending',
  total_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE CASCADE,
  status po_status NOT NULL DEFAULT 'pending',
  total_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  requested_at TIMESTAMPTZ DEFAULT NOW(),
  status inventory_count_status NOT NULL DEFAULT 'pending',
  counted_quantity INT,
  warehouse_quantity_at_request INT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN CREATE POLICY "Allow public read-write for branches" ON public.branches FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for suppliers" ON public.suppliers FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for users" ON public.users FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for products" ON public.products FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for branch_limits" ON public.branch_limits FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for branch_orders" ON public.branch_orders FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for purchase_orders" ON public.purchase_orders FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for inventory_counts" ON public.inventory_counts FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for distributions" ON public.distributions FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE POLICY "Allow public read-write for app_settings" ON public.app_settings FOR ALL USING (true) WITH CHECK (true); EXCEPTION WHEN duplicate_object THEN null; END $$;
`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(sql);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = sql;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      toast.success('Script SQL copiado para a área de transferência!');
    } catch (e) {
      toast.error('Erro ao copiar Script SQL. Tente selecionar o texto manualmente.');
    }
  };
  
  // User creation state
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'branch' as any,
    branchId: ''
  });

  // User editing state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isEditUserOpen, setIsEditUserOpen] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editUserData, setEditUserData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'branch' as any,
    branchId: ''
  });

  const handleOpenEditUser = (u: User) => {
    setEditingUser(u);
    setEditUserData({
      name: u.name || '',
      email: u.email || '',
      password: u.password || '123456',
      role: u.role || 'branch',
      branchId: u.branchId || ''
    });
    setShowEditPassword(false);
    setIsEditUserOpen(true);
  };

  const handleSaveEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editUserData.name.trim()) {
      toast.error('Informe o nome do usuário');
      return;
    }
    if (!editUserData.email.trim()) {
      toast.error('Informe o e-mail do usuário');
      return;
    }

    const updatedBranchId = editUserData.role === 'branch' 
      ? editUserData.branchId 
      : (editUserData.branchId || '');

    updateUser(editingUser.id, {
      name: editUserData.name.trim(),
      email: editUserData.email.trim(),
      password: editUserData.password ? editUserData.password.trim() : '123456',
      role: editUserData.role,
      branchId: updatedBranchId
    });

    setIsEditUserOpen(false);
    setEditingUser(null);
    toast.success(`Usuário "${editUserData.name}" atualizado com sucesso! (Nome, Senha, Cargo e Filial salvos)`);
  };

  // Branch creation state
  const [newBranch, setNewBranch] = useState({
    name: '',
    location: '',
    manager: ''
  });

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.name || !newUser.email) {
      toast.error('Preencha os campos obrigatórios');
      return;
    }
    addUser({
      ...newUser,
      password: newUser.password || '123456'
    });
    setNewUser({ name: '', email: '', password: '', role: 'branch', branchId: '' });
    toast.success('Usuário criado com sucesso!');
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranch.name.trim() || !newBranch.location.trim() || !newBranch.manager.trim()) {
      toast.error('Preencha todos os campos obrigatórios da filial');
      return;
    }
    setIsSavingBranch(true);
    try {
      const res = await addBranch(newBranch);
      if (res.success) {
        setNewBranch({ name: '', location: '', manager: '' });
        toast.success('Filial criada e salva no banco de dados com sucesso!');
      } else {
        toast.error(`Erro ao salvar filial no banco: ${res.error || 'Verifique a conexão com o Supabase.'}`);
      }
    } finally {
      setIsSavingBranch(false);
    }
  };

  const handleRefreshBranchesFromDb = async () => {
    setIsRefreshingBranches(true);
    try {
      await refreshData({ tables: ['branches'], force: true });
      toast.success('Lista de filiais sincronizada com o banco de dados.');
    } finally {
      setIsRefreshingBranches(false);
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        updateSettings({ companyLogo: reader.result as string });
        toast.success('Logo atualizada!');
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold text-slate-900">Configurações do Sistema</h2>
        <p className="text-slate-500 font-medium">Gerencie usuários, identidade visual e parâmetros globais.</p>
      </div>

      <Tabs
        defaultValue="general"
        className="w-full"
        onValueChange={(value) => {
          if (value === 'branches') {
            refreshData({ tables: ['branches'], force: true });
          }
        }}
      >
        <TabsList className="bg-white border border-slate-200 p-1 rounded-lg mb-6">
          <TabsTrigger value="general" className="rounded-lg px-6 flex gap-2">
            <ImageIcon size={16} /> Identidade
          </TabsTrigger>
          <TabsTrigger value="branches" className="rounded-lg px-6 flex gap-2">
            <Building size={16} /> Filiais
          </TabsTrigger>
          <TabsTrigger value="users" className="rounded-lg px-6 flex gap-2">
            <Users size={16} /> Usuários
          </TabsTrigger>
          <TabsTrigger value="classifications" className="rounded-lg px-6 flex gap-2">
            <Tag size={16} /> Classificações
          </TabsTrigger>
          <TabsTrigger value="database" className="rounded-lg px-6 flex gap-2">
            <Database size={16} /> Banco de Dados Supabase
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <Card className="border-none shadow-sm">
            <CardHeader>
              <CardTitle>Identidade Visual</CardTitle>
              <CardDescription>Personalize a aparência do MOX com a marca da sua empresa.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <Label className="text-base font-bold text-slate-900">Logo Ativa no Sistema</Label>
                <div className="flex flex-col sm:flex-row items-center gap-6 p-6 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                  <div className="w-48 h-24 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-center overflow-hidden shadow-lg p-2 shrink-0">
                    {settings?.companyLogo ? (
                      <img src={settings.companyLogo} alt="Logo Lojas Ramos" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={DEFAULT_LOJAS_RAMOS_LOGO} alt="Logo Lojas Ramos Padrão" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                    )}
                  </div>
                  <div className="flex-1 space-y-3">
                    <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                      Esta é a logo exibida no menu superior esquerdo, nos relatórios, pedidos de compra, etiquetas de caixa e romaneios em PDF de Lojas Ramos.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" className="relative overflow-hidden cursor-pointer bg-white text-slate-700 font-bold text-xs h-9">
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="absolute inset-0 opacity-0 cursor-pointer" 
                          onChange={handleLogoChange}
                        />
                        Fazer Upload de Nova Logo
                      </Button>

                      <Button 
                        variant="outline"
                        onClick={() => {
                          updateSettings({ companyLogo: DEFAULT_LOJAS_RAMOS_LOGO });
                          toast.success('Logo oficial Lojas Ramos redefinida como padrão!');
                        }}
                        className="bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100 font-bold text-xs h-9"
                      >
                        Restaurar Padrão Lojas Ramos
                      </Button>

                      {settings?.companyLogo && (
                        <Button 
                          variant="outline" 
                          className="border-slate-200 text-slate-700 hover:bg-slate-100 flex gap-1.5 text-xs h-9 font-bold"
                          onClick={() => {
                            try {
                              const link = document.createElement('a');
                              link.href = settings.companyLogo;
                              link.download = 'logo_lojas_ramos.png';
                              document.body.appendChild(link);
                              link.click();
                              document.body.removeChild(link);
                              toast.success('Logo exportada com sucesso!');
                            } catch (e) {
                              toast.error('Erro ao exportar logo');
                            }
                          }}
                        >
                          <Download size={14} /> Exportar Logo
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Pre-defined Lojas Ramos Logos Gallery */}
              <div className="space-y-4 pt-6 border-t border-slate-200">
                <div>
                  <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                    <ImageIcon className="text-cyan-600" size={18} />
                    <span>Logos das Lojas Ramos Disponíveis</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    Escolha uma das opções de logo pré-configuradas para a rede Lojas Ramos e aplique instantaneamente em todo o sistema.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {LOJAS_RAMOS_LOGOS.map((logo) => {
                    const isSelected = (settings?.companyLogo || DEFAULT_LOJAS_RAMOS_LOGO) === logo.svgDataUri;
                    return (
                      <div 
                        key={logo.id}
                        className={`border rounded-xl p-4 flex flex-col justify-between gap-3 transition-all ${
                          isSelected 
                            ? 'border-cyan-500 bg-cyan-50/30 shadow-md ring-2 ring-cyan-500/20' 
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-slate-900">{logo.name}</span>
                            <Badge className={isSelected ? 'bg-cyan-600 text-white font-bold' : 'bg-slate-100 text-slate-600 font-bold'}>
                              {logo.tag}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500 leading-relaxed">{logo.description}</p>
                        </div>

                        {/* Preview Box */}
                        <div className="w-full h-24 bg-slate-950 rounded-lg p-3 flex items-center justify-center shadow-inner overflow-hidden border border-slate-800">
                          <img src={logo.svgDataUri} alt={logo.name} className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                        </div>

                        <Button
                          onClick={() => {
                            updateSettings({ companyLogo: logo.svgDataUri });
                            toast.success(`Logo "${logo.name}" aplicada com sucesso!`);
                          }}
                          variant={isSelected ? "default" : "outline"}
                          className={`w-full font-bold h-9 text-xs flex items-center justify-center gap-1.5 ${
                            isSelected 
                              ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm' 
                              : 'border-slate-300 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check size={14} /> Logo Ativa
                            </>
                          ) : (
                            'Aplicar esta Logo'
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm mt-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-slate-900">
                <Play size={18} className="text-cyan-500 fill-cyan-500" />
                Vinheta de Abertura do Sistema
              </CardTitle>
              <CardDescription>
                Personalize a vinheta cinematográfica de entrada que é exibida quando um usuário realiza o login no sistema.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-slate-50 border border-slate-100 rounded-lg gap-4">
                <div className="space-y-0.5">
                  <Label className="text-sm font-semibold text-slate-900">Ativar Vinheta de Login</Label>
                  <p className="text-xs text-slate-500">Quando habilitada, a animação de introdução será exibida a cada nova sessão de login de usuários.</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant={settings?.vignetteEnabled !== false ? "default" : "outline"}
                    className={settings?.vignetteEnabled !== false ? "bg-cyan-600 hover:bg-cyan-700 text-white" : ""}
                    onClick={() => updateSettings({ vignetteEnabled: true })}
                  >
                    Ativado
                  </Button>
                  <Button
                    type="button"
                    variant={settings?.vignetteEnabled === false ? "default" : "outline"}
                    className={settings?.vignetteEnabled === false ? "bg-slate-300 text-slate-700 hover:bg-slate-400" : ""}
                    onClick={() => updateSettings({ vignetteEnabled: false })}
                  >
                    Desativado
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <Label className="text-sm font-semibold text-slate-900">Três Palavras de Eficiência</Label>
                  <p className="text-xs text-slate-500">Estas três palavras serão exibidas e destacadas de forma sequencial na animação inicial.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[0, 1, 2].map((idx) => {
                    const defaultWords = ['Agilidade', 'Precisão', 'Controle'];
                    const currentWord = settings?.vignetteWords?.[idx] ?? defaultWords[idx];
                    return (
                      <div key={idx} className="space-y-2">
                        <Label className="text-xs text-slate-500 font-bold uppercase tracking-wider">Palavra {idx + 1}</Label>
                        <Input
                          value={currentWord}
                          onChange={(e) => {
                            const currentWords = [...(settings?.vignetteWords || defaultWords)];
                            currentWords[idx] = e.target.value;
                            updateSettings({ vignetteWords: currentWords });
                          }}
                          placeholder={`Palavra ${idx + 1}`}
                          className="border-slate-200"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-4 items-center justify-between">
                <div className="text-xs text-slate-500 font-medium">
                  Quer ver como ficou a sua animação com o logotipo e textos novos em tela cheia?
                </div>
                <Button 
                  type="button"
                  variant="outline" 
                  className="border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-2 w-full sm:w-auto"
                  onClick={() => {
                    toast.info("Iniciando visualização da vinheta...");
                    (window as any).triggerMoxVignette?.();
                  }}
                >
                  <Eye size={16} className="text-cyan-500" /> Pré-visualizar Vinheta
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-1 border-none shadow-sm h-fit">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus size={20} className="text-brand-600" />
                  Novo Usuário
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddUser} className="space-y-4">
                  <div className="space-y-2">
                    <Label>Nome Completo</Label>
                    <Input 
                      value={newUser.name} 
                      onChange={e => setNewUser({...newUser, name: e.target.value})} 
                      placeholder="Ex: Carlos Oliveira"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>E-mail (Login)</Label>
                    <Input 
                      type="email"
                      value={newUser.email} 
                      onChange={e => setNewUser({...newUser, email: e.target.value})} 
                      placeholder="carlos@empresa.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Senha de Acesso</Label>
                    <Input 
                      type="text"
                      value={newUser.password} 
                      onChange={e => setNewUser({...newUser, password: e.target.value})} 
                      placeholder="Ex: 123456 (Padrão se em branco)"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Nível de Acesso</Label>
                    <Select value={newUser.role} onValueChange={v => setNewUser({...newUser, role: v as any})}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admin">Administrador</SelectItem>
                        <SelectItem value="logistics">Logística</SelectItem>
                        <SelectItem value="branch">Gerente de Filial</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  
                  {newUser.role === 'branch' && (
                    <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                      <Label>Vincular à Filial</Label>
                      <SearchableSelect
                        value={newUser.branchId}
                        onChange={v => setNewUser({...newUser, branchId: v})}
                        placeholder="Selecione a filial..."
                        searchPlaceholder="Digite nome ou código da filial..."
                        options={branches.map(b => ({
                          value: b.id,
                          label: b.name,
                          code: b.code,
                          sublabel: b.location
                        }))}
                      />
                    </div>
                  )}

                  <Button type="submit" className="w-full bg-brand-600 hover:bg-brand-700 mt-4">
                    Criar Usuário
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2 border-none shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-4">
                <div>
                  <CardTitle>Usuários Cadastrados</CardTitle>
                  <CardDescription>Gerencie, importe e exporte os usuários e acessos do sistema.</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <ImportExcelModal type="users" triggerText="Importar Excel" />
                  <ExportExcelModal
                    title="Exportar Cadastro de Usuários"
                    description="Faça o download da relação completa de usuários cadastrados."
                    data={users.map(u => ({
                      ID: u.id,
                      Nome: u.name,
                      Email: u.email,
                      Senha: u.password || '123',
                      Funcao: u.role,
                      Filial: branches.find(b => b.id === u.branchId)?.name || 'Global / Sem vínculo'
                    }))}
                    defaultFilename="usuarios_cadastrados"
                    sheetName="Usuarios"
                    columns={[
                      { key: 'ID', label: 'ID do Usuário' },
                      { key: 'Nome', label: 'Nome Completo' },
                      { key: 'Email', label: 'E-mail' },
                      { key: 'Senha', label: 'Senha de Acesso' },
                      { key: 'Funcao', label: 'Nível de Acesso' },
                      { key: 'Filial', label: 'Filial' },
                    ]}
                  />
                </div>
              </CardHeader>
              <CardContent>
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Senha</TableHead>
                        <TableHead>Acesso</TableHead>
                        <TableHead>Vínculo</TableHead>
                        <TableHead className="text-right w-[80px]">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedUsers.map((u) => (
                        <TableRow key={u.id}>
                          <TableCell className="py-2.5 px-3">
                            <div className="font-medium text-slate-800 text-xs md:text-sm break-words">{u.name}</div>
                            <div className="text-[11px] text-slate-500 break-words">{u.email}</div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap py-2.5 px-3">
                            <span className="font-mono text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded border border-slate-200">
                              {u.password || '123'}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap py-2.5 px-3">
                            <Badge variant="outline" className="capitalize flex w-fit gap-1 items-center text-xs">
                              <Shield size={12} className="text-slate-400" />
                              {u.role}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-2.5 px-3">
                            {u.branchId ? (
                              <span className="text-xs md:text-sm text-slate-600 break-words block">
                                {branches.find(b => b.id === u.branchId)?.name}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 italic">Global</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap py-2.5 px-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-slate-400 hover:text-brand-600 hover:bg-brand-50 h-8 w-8"
                                onClick={() => handleOpenEditUser(u)}
                                title="Editar Usuário"
                              >
                                <Pencil size={15} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 h-8 w-8"
                                onClick={() => {
                                  deleteUser(u.id);
                                  toast.success(`Usuário "${u.name}" excluído com sucesso.`);
                                }}
                                title="Excluir Usuário"
                              >
                                <Trash2 size={15} />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Pagination
                  currentPage={currentUsersPage}
                  totalPages={Math.ceil(users.length / 15)}
                  onPageChange={setCurrentUsersPage}
                  totalItems={users.length}
                  itemsPerPage={15}
                />
              </CardContent>
            </Card>
          </div>

          <Dialog open={isEditUserOpen} onOpenChange={setIsEditUserOpen}>
            <DialogContent className="max-w-md bg-white">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-slate-900 font-bold">
                  <Pencil size={18} className="text-brand-600" />
                  Editar Usuário
                </DialogTitle>
                <DialogDescription>
                  Altere o nome, e-mail, senha de acesso, nível de acesso e filial vinculada.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSaveEditUser} className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label className="text-slate-700 font-semibold">Nome Completo</Label>
                  <Input 
                    value={editUserData.name} 
                    onChange={e => setEditUserData({...editUserData, name: e.target.value})} 
                    placeholder="Ex: Carlos Oliveira"
                    className="border-slate-300 focus:border-brand-500"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-700 font-semibold">E-mail (Login)</Label>
                  <Input 
                    type="email"
                    value={editUserData.email} 
                    onChange={e => setEditUserData({...editUserData, email: e.target.value})} 
                    placeholder="carlos@empresa.com"
                    className="border-slate-300 focus:border-brand-500"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-700 font-semibold">Senha de Acesso</Label>
                  <div className="relative">
                    <Input 
                      type={showEditPassword ? "text" : "password"}
                      value={editUserData.password} 
                      onChange={e => setEditUserData({...editUserData, password: e.target.value})} 
                      placeholder="Nova senha..."
                      className="pr-10 border-slate-300 focus:border-brand-500 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword(!showEditPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                      title={showEditPassword ? "Ocultar Senha" : "Exibir Senha"}
                    >
                      {showEditPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-700 font-semibold">Nível de Acesso (Cargo)</Label>
                  <Select 
                    value={editUserData.role} 
                    onValueChange={v => setEditUserData({...editUserData, role: v as any})}
                  >
                    <SelectTrigger className="border-slate-300">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Administrador (Acesso Total)</SelectItem>
                      <SelectItem value="logistics">Logística / Almoxarifado</SelectItem>
                      <SelectItem value="branch">Gerente de Filial (Loja)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-slate-700 font-semibold">Vincular à Filial</Label>
                    {editUserData.role !== 'branch' && (
                      <span className="text-[10px] text-slate-400 italic">(Opcional para Admin/Logística)</span>
                    )}
                  </div>
                  <SearchableSelect
                    value={editUserData.branchId}
                    onChange={v => setEditUserData({...editUserData, branchId: v})}
                    placeholder="Selecione a filial..."
                    searchPlaceholder="Digite nome ou código da filial..."
                    clearable={true}
                    options={branches.map(b => ({
                      value: b.id,
                      label: b.name,
                      code: b.code,
                      sublabel: b.location
                    }))}
                  />
                </div>

                <DialogFooter className="pt-4 flex gap-2 justify-end">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setIsEditUserOpen(false)}
                    className="border-slate-300 text-slate-700 hover:bg-slate-100"
                  >
                    Cancelar
                  </Button>
                  <Button 
                    type="submit" 
                    className="bg-brand-600 hover:bg-brand-700 text-white font-bold"
                  >
                    Salvar Alterações
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </TabsContent>

        <TabsContent value="branches">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-slate-900">
            <Card className="lg:col-span-1 border-none shadow-sm h-fit">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building size={20} className="text-cyan-600" />
                  Nova Filial
                </CardTitle>
                <CardDescription>Insira os detalhes para cadastrar uma nova unidade/loja no sistema.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddBranch} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-slate-700">Nome da Filial</Label>
                    <Input 
                      value={newBranch.name} 
                      onChange={e => setNewBranch({...newBranch, name: e.target.value})} 
                      placeholder="Ex: Filial Sul"
                      className="border-slate-200"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-700">Localização / Endereço</Label>
                    <Input 
                      value={newBranch.location} 
                      onChange={e => setNewBranch({...newBranch, location: e.target.value})} 
                      placeholder="Ex: Av. Ipiranga, 1200 - Porto Alegre"
                      className="border-slate-200"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-700">Gerente Responsável</Label>
                    <Input 
                      value={newBranch.manager} 
                      onChange={e => setNewBranch({...newBranch, manager: e.target.value})} 
                      placeholder="Ex: Roberto Silva"
                      className="border-slate-200"
                    />
                  </div>

                  <Button type="submit" disabled={isSavingBranch} className="w-full bg-cyan-600 hover:bg-cyan-700 mt-4 text-white font-bold">
                    {isSavingBranch ? 'Salvando no Banco...' : 'Criar Filial'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2 border-none shadow-sm">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle>Filiais Cadastradas</CardTitle>
                    <Badge variant="outline" className="text-xs font-bold border-slate-200 text-slate-600">
                      {branches.length} no banco
                    </Badge>
                  </div>
                  <CardDescription>Lista sincronizada diretamente da tabela de filiais do Supabase.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRefreshBranchesFromDb}
                    disabled={isRefreshingBranches}
                    className="gap-1.5 text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw size={14} className={isRefreshingBranches ? 'animate-spin text-cyan-600' : 'text-cyan-600'} />
                    {isRefreshingBranches ? 'Atualizando...' : 'Atualizar do Banco'}
                  </Button>
                  <ImportExcelModal type="branches" triggerText="Importar Excel" />
                  <ExportExcelModal
                    title="Exportar Cadastro de Filiais"
                    description="Faça o download da lista completa de filiais e lojas cadastradas."
                    data={branches.map(b => ({
                      ID: b.id,
                      Nome: b.name,
                      Localizacao: b.location,
                      Gerente: b.manager
                    }))}
                    defaultFilename="filiais_cadastradas"
                    sheetName="Filiais"
                    columns={[
                      { key: 'ID', label: 'ID da Filial' },
                      { key: 'Nome', label: 'Nome da Filial' },
                      { key: 'Localizacao', label: 'Localização / Endereço' },
                      { key: 'Gerente', label: 'Gerente Responsável' },
                    ]}
                  />
                </div>
              </CardHeader>
              <CardContent>
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Identificação</TableHead>
                        <TableHead>Localização</TableHead>
                        <TableHead>Gerente</TableHead>
                        <TableHead className="text-right w-[80px]">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedBranches.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell className="py-2.5 px-3">
                            <div className="font-semibold text-slate-800 text-xs md:text-sm break-words">{b.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">ID: {b.id}</div>
                          </TableCell>
                          <TableCell className="py-2.5 px-3">
                            <span className="text-xs md:text-sm text-slate-600 font-medium break-words block">{b.location}</span>
                          </TableCell>
                          <TableCell className="py-2.5 px-3">
                            <span className="text-xs md:text-sm text-slate-700 font-medium break-words block">{b.manager}</span>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap py-2.5 px-3">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 h-8 w-8"
                              onClick={async () => {
                                const res = await deleteBranch(b.id);
                                if (res.success) {
                                  toast.success(`Filial "${b.name}" excluída do banco de dados com sucesso.`);
                                } else {
                                  toast.error(`Erro ao excluir filial no banco: ${res.error || 'Erro desconhecido'}`);
                                }
                              }}
                            >
                              <Trash2 size={15} />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {branches.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-slate-400 py-8 italic">
                            Nenhuma filial encontrada no banco de dados.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                <Pagination
                  currentPage={safeBranchesPage}
                  totalPages={totalBranchesPages}
                  onPageChange={setCurrentBranchesPage}
                  totalItems={branches.length}
                  itemsPerPage={15}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="classifications">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-slate-900 animate-in fade-in slide-in-from-top-2 duration-300">
            <Card className="lg:col-span-1 border-none shadow-sm h-fit">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Tag size={20} className="text-cyan-600" />
                  Nova Classificação
                </CardTitle>
                <CardDescription>Crie uma classificação/categoria de produtos para ser selecionada no cadastro de produtos.</CardDescription>
              </CardHeader>
              <CardContent>
                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newClassification.trim()) {
                      toast.error('O nome da classificação não pode estar vazio');
                      return;
                    }
                    addProductClassification(newClassification);
                    setNewClassification('');
                    toast.success('Classificação criada com sucesso!');
                  }} 
                  className="space-y-4"
                >
                  <div className="space-y-2">
                    <Label className="text-slate-700">Nome da Classificação</Label>
                    <Input 
                      value={newClassification} 
                      onChange={e => setNewClassification(e.target.value)} 
                      placeholder="Ex: Alimentos, Bebidas, Higiene"
                      className="border-slate-200"
                    />
                  </div>

                  <Button type="submit" className="w-full bg-cyan-600 hover:bg-cyan-700 mt-4 text-white font-bold">
                    Criar Classificação
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2 border-none shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
              <CardHeader>
                <CardTitle>Classificações Cadastradas</CardTitle>
                <CardDescription>Lista de classificações ativas que serão exibidas durante o cadastro de mercadorias.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Classificação</TableHead>
                        <TableHead className="text-right w-[100px]">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {productClassifications && paginatedClassifications.map((c) => (
                        <TableRow key={c}>
                          <TableCell>
                            <div className="font-semibold text-slate-800">{c}</div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              type="button"
                              className="text-slate-400 hover:text-red-650 hover:bg-red-50 rounded-lg p-0 h-8 w-8 inline-flex items-center justify-center"
                              onClick={() => {
                                deleteProductClassification(c);
                                toast.success(`Classificação "${c}" excluída!`);
                              }}
                            >
                              <Trash2 size={15} />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {(!productClassifications || productClassifications.length === 0) && (
                        <TableRow>
                          <TableCell colSpan={2} className="text-center text-slate-400 py-8 italic">
                            Nenhuma classificação cadastrada.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                <Pagination
                  currentPage={currentClassificationsPage}
                  totalPages={Math.ceil((productClassifications || []).length / 15)}
                  onPageChange={setCurrentClassificationsPage}
                  totalItems={(productClassifications || []).length}
                  itemsPerPage={15}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="database">
          <div className="space-y-6 text-slate-900 animate-in fade-in slide-in-from-top-2 duration-300">
            {/* Formulario de Conexao Supabase */}
            <Card className="border-none shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-xl font-bold">
                    <Database size={22} className="text-cyan-600" />
                    Conexão ao Banco de Dados Supabase
                  </CardTitle>
                  <CardDescription>
                    Insira a URL e a Chave de API (Anon Key) do seu projeto Supabase para ativar a sincronização em tempo real na nuvem.
                  </CardDescription>
                </div>
                {isSupabaseConfigured() ? (
                  <Badge className="bg-emerald-500/10 text-emerald-600 border border-emerald-500/30 px-3 py-1 text-xs font-bold flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-emerald-600" /> Credenciais Configuradas
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border border-amber-500/30 px-3 py-1 text-xs font-bold flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-amber-600" /> Modo Local (localStorage)
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Passo a passo para Novo Projeto */}
                <div className="bg-gradient-to-r from-cyan-950/10 via-slate-50 to-blue-950/10 border border-cyan-500/30 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <Sparkles size={18} className="text-cyan-600" />
                      Como Migrar ou Jogar os Dados em um Novo Projeto Supabase (Em 5 Passos Rápidos):
                    </h3>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportFullBackupJson}
                      className="border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs shrink-0 shadow-xs"
                    >
                      <Download size={14} className="mr-1.5 text-cyan-600" />
                      Baixar Backup de Segurança (JSON)
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-cyan-700 mb-1.5 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[11px] font-bold">1</span>
                          Criar Projeto
                        </div>
                        <p className="text-slate-600 text-[11px] leading-relaxed">
                          Acesse <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-cyan-600 underline font-semibold">supabase.com</a> e crie um novo projeto gratuito.
                        </p>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-cyan-700 mb-1.5 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[11px] font-bold">2</span>
                          Rodar o SQL
                        </div>
                        <p className="text-slate-600 text-[11px] leading-relaxed">
                          Copie o script no botão <strong>"Copiar SQL"</strong> abaixo, cole no <strong>SQL Editor</strong> do Supabase e clique em <strong>Run</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-cyan-700 mb-1.5 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[11px] font-bold">3</span>
                          Pegar as Chaves
                        </div>
                        <p className="text-slate-600 text-[11px] leading-relaxed">
                          No Supabase vá em <strong>Settings &gt; API</strong> e copie a <strong>Project URL</strong> e a <strong>anon public key</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-cyan-700 mb-1.5 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center text-[11px] font-bold">4</span>
                          Salvar Credenciais
                        </div>
                        <p className="text-slate-600 text-[11px] leading-relaxed">
                          Cole nos campos abaixo e clique em <strong>"Salvar Credenciais"</strong> e depois em <strong>"Testar Conexão"</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="bg-emerald-50/90 p-3 rounded-lg border border-emerald-300 text-xs shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-emerald-800 mb-1.5 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-emerald-200 text-emerald-900 flex items-center justify-center text-[11px] font-bold">5</span>
                          Enviar os Dados
                        </div>
                        <p className="text-emerald-900 text-[11px] leading-relaxed font-medium">
                          Clique em <strong>"Enviar Todos os Dados Locais para o Supabase"</strong>. Todos os seus dados serão carregados!
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveSupabaseConfig} className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-slate-700">URL do Projeto Supabase (Project URL)</Label>
                      <Input
                        type="text"
                        placeholder="Ex: https://xxxx.supabase.co"
                        value={supabaseUrlInput}
                        onChange={(e) => setSupabaseUrlInput(e.target.value)}
                        className="bg-white border-slate-300 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-slate-700">Chave Anônima de API (Anon / Public Key)</Label>
                      <Input
                        type="password"
                        placeholder="Ex: eyJhbGciOi..."
                        value={supabaseKeyInput}
                        onChange={(e) => setSupabaseKeyInput(e.target.value)}
                        className="bg-white border-slate-300 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-800 select-none">
                      <input 
                        type="checkbox" 
                        checked={stripBase64OnSync} 
                        onChange={(e) => setStripBase64OnSync(e.target.checked)}
                        className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 border-slate-300 cursor-pointer"
                      />
                      <span>Otimizar produtos para o Plano Gratuito (enviar sem fotos para economizar tráfego do banco)</span>
                    </label>
                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px] shrink-0 font-bold">
                      Recomendado para Plano Gratuito (0% de Egress)
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs shadow-xs">
                      <CheckCircle2 size={15} className="mr-1.5" /> Salvar Credenciais
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleTestSupabaseConnection}
                      className="border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs"
                    >
                      <Play size={15} className="mr-1.5 text-cyan-600" /> Testar Conexão Supabase
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSyncingSupabase}
                      onClick={handleSyncToSupabase}
                      className="border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs shadow-xs"
                    >
                      <Database size={15} className="mr-1.5 text-emerald-600" />
                      {isSyncingSupabase ? 'Sincronizando...' : 'Enviar Todos os Dados Locais para o Supabase'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (confirm('Deseja limpar o cache local e recarregar os dados limpos do Supabase?')) {
                          mockDb.clearCache();
                        }
                      }}
                      className="border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-xs"
                    >
                      <Trash2 size={15} className="mr-1.5 text-rose-600" />
                      Limpar Cache Local e Recarregar
                    </Button>
                  </div>
                </form>

                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <Terminal size={16} className="text-cyan-600" />
                        Script de Migração SQL Supabase
                      </h4>
                      <p className="text-xs text-slate-500">
                        Copie este script e cole no <strong>SQL Editor</strong> do painel Supabase (https://supabase.com/dashboard) para criar a estrutura completa de tabelas e permissões RLS.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleCopySQLScript}
                      className="border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 font-bold text-xs shrink-0"
                    >
                      <Copy size={14} className="mr-1.5" /> Copiar SQL
                    </Button>
                  </div>

                  <div className="bg-slate-950 text-slate-200 p-4 rounded-lg font-mono text-xs overflow-x-auto space-y-2 border border-slate-800">
                    <div className="text-slate-400 font-bold">// Tabelas relacionais inclusas na migração Supabase:</div>
                    <div className="text-cyan-400">1. public.branches (Filiais - 40 lojas)</div>
                    <div className="text-cyan-400">2. public.suppliers (Fornecedores & Fábricas)</div>
                    <div className="text-cyan-400">3. public.users (Usuários, Cargos & Acessos)</div>
                    <div className="text-cyan-400">4. public.products (Produtos & Estoque Central)</div>
                    <div className="text-cyan-400">5. public.branch_orders (Pedidos & Solicitações)</div>
                    <div className="text-cyan-400 font-bold mt-2 text-slate-400">// Arquivo de migração gerado: /supabase/schema.sql</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

      </Tabs>
    </div>
  );
}
