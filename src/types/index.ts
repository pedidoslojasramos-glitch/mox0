export type UserRole = 'admin' | 'branch' | 'logistics';

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  branchId?: string;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  category: string;
  unit: string;
  price: number;
  currentStock: number;
  minStock: number;
  image?: string;
}

export interface Supplier {
  id: string;
  name: string;
  code: string;
  cnpj: string;
  contact: string;
}

export type POStatus = 'pending' | 'approved' | 'checked' | 'received';

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  items: {
    productId: string;
    quantity: number;
  }[];
  status: POStatus;
  totalValue: number;
  createdAt: any; // Timestamp
}

export interface Branch {
  id: string;
  name: string;
  location: string;
  manager: string;
  code?: string;
}

export interface BranchLimits {
  branchId: string;
  maxOrderBudget: number; // verba total por pedido
  productMonthlyLimits: { [productId: string]: number }; // quantidade maxima mensal por produto
}

export interface InventoryCount {
  id: string;
  productId: string;
  requestedAt: string;
  status: 'pending' | 'completed' | 'cancelled';
  countedQuantity?: number;
  warehouseQuantityAtRequest: number;
}

export type OrderStatus = 'pending' | 'approved' | 'rejected' | 'picking' | 'picked' | 'invoiced' | 'loading' | 'shipped' | 'delivered' | 'discrepancy';

export interface BranchOrder {
  id: string;
  orderCode?: string;
  branchId: string;
  items: {
    productId: string;
    quantity: number;
  }[];
  status: OrderStatus;
  totalValue: number;
  createdAt: any; // Timestamp
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
  recipientName?: string;
  orderType?: 'order' | 'distribution' | 'epi';
}

export type DistributionType = 'general' | 'epi';

export interface Distribution {
  id: string;
  type?: DistributionType;
  recipients?: { [branchId: string]: string };
  items: {
    productId: string;
    quantityPerBranch: {
      branchId: string;
      quantity: number;
      recipientName?: string;
    }[];
  }[];
  createdAt: any;
}

export interface DeliveryRoute {
  dayKey: string; // 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'
  dayName: string; // 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'
  branchIds: string[];
  driverName?: string;
  vehiclePlate?: string;
  notes?: string;
}

export type DispatchOrderScope = 'branch_order' | 'distribution' | 'all';

export interface DispatchBoard {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  orderScope: DispatchOrderScope;
  branchIds: string[];
  sourceRouteKeys?: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}
