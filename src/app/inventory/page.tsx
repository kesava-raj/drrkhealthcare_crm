'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Medicine, Supplier, Batch } from '@/types/database';
import {
  fetchMedicines,
  fetchSuppliers,
  saveMedicine,
  softDeleteMedicine,
  saveBatch,
  softDeleteBatch,
  subscribeToRealtimeUpdates,
} from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import AddEditMedicineModal from '@/components/inventory/AddEditMedicineModal';
import MedicineDetailModal from '@/components/inventory/MedicineDetailModal';
import {
  Search,
  Plus,
  SlidersHorizontal,
  Download,
  Package,
  AlertTriangle,
  XCircle,
  Pill,
  Syringe,
  Droplets,
  FlaskConical,
  Sparkles,
  HeartPulse,
  Eye,
  Edit,
  Trash2,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

const CATEGORY_CARDS = [
  { key: 'Tablet', label: 'Tablets', icon: Pill },
  { key: 'Injection', label: 'Injections', icon: Syringe },
  { key: 'Ointment / Gel', label: 'Ointments & Gels', icon: Sparkles },
  { key: 'Syrup', label: 'Syrups & Liquids', icon: FlaskConical },
  { key: 'Capsule', label: 'Capsules', icon: Package },
  { key: 'Eye / Ear Drops', label: 'Eye & Nasal Drops', icon: Droplets },
  { key: 'Powder / Sachet', label: 'Powders & Sachets', icon: HeartPulse },
  { key: 'IV_AND_OTHER', label: 'IV Fluids & Supplies', icon: Package },
];

const PAGE_SIZE = 12;

export default function InventoryPage() {
  const { canEditInventory, canDelete, user } = useAuth();
  const currencySymbol = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '₹';

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'EXPIRING_SOON' | 'RX_ONLY'
  >('ALL');
  const [showFiltersBar, setShowFiltersBar] = useState(false);
  const [sortBy, setSortBy] = useState<'NAME' | 'STOCK_ASC' | 'STOCK_DESC' | 'MRP_DESC'>('NAME');
  const [currentPage, setCurrentPage] = useState(1);

  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [selectedMedicineForEdit, setSelectedMedicineForEdit] = useState<Medicine | null>(null);
  const [selectedMedicineForDetail, setSelectedMedicineForDetail] = useState<Medicine | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) setSearchQuery(q);
    }
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [medsData, supsData] = await Promise.all([fetchMedicines(), fetchSuppliers()]);
      setMedicines(medsData);
      setSuppliers(supsData);

      if (selectedMedicineForDetail) {
        const refreshed = medsData.find((m) => m.id === selectedMedicineForDetail.id);
        if (refreshed) setSelectedMedicineForDetail(refreshed);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return subscribeToRealtimeUpdates(loadData);
  }, []);

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let lowStock = 0;
    let outOfStock = 0;
    const catCounts: Record<string, { items: number; units: number }> = {};

    for (const m of medicines) {
      const stock = m.total_stock || 0;
      totalUnits += stock;
      if (stock <= 0) outOfStock++;
      else if (m.is_low_stock) lowStock++;

      const bucketKey =
        m.category === 'IV Infusion' ||
        m.category === 'Inhaler / Rotacap' ||
        m.category === 'Suspension' ||
        m.category === 'Other'
          ? 'IV_AND_OTHER'
          : m.category;

      if (!catCounts[bucketKey]) catCounts[bucketKey] = { items: 0, units: 0 };
      catCounts[bucketKey].items += 1;
      catCounts[bucketKey].units += stock;
    }

    return {
      totalProducts: medicines.length,
      totalUnits,
      lowStock,
      outOfStock,
      catCounts,
    };
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = medicines.filter((med) => {
      if (q) {
        const match =
          med.name.toLowerCase().includes(q) ||
          med.generic_name.toLowerCase().includes(q) ||
          med.category.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (selectedCategory !== 'ALL') {
        if (selectedCategory === 'IV_AND_OTHER') {
          if (
            !['IV Infusion', 'Inhaler / Rotacap', 'Suspension', 'Other'].includes(med.category)
          ) {
            return false;
          }
        } else if (med.category !== selectedCategory) {
          return false;
        }
      }

      const stock = med.total_stock || 0;
      if (statusFilter === 'IN_STOCK') return stock > med.reorder_level;
      if (statusFilter === 'LOW_STOCK') return stock > 0 && Boolean(med.is_low_stock);
      if (statusFilter === 'OUT_OF_STOCK') return stock <= 0;
      if (statusFilter === 'EXPIRING_SOON') return Boolean(med.has_expiring_soon);
      if (statusFilter === 'RX_ONLY') return med.prescription_required;

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'STOCK_ASC') return (a.total_stock || 0) - (b.total_stock || 0);
      if (sortBy === 'STOCK_DESC') return (b.total_stock || 0) - (a.total_stock || 0);
      if (sortBy === 'MRP_DESC') return (b.mrp || 0) - (a.mrp || 0);
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [medicines, searchQuery, selectedCategory, statusFilter, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedCategory, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredMedicines.length / PAGE_SIZE));
  const paginatedMedicines = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredMedicines.slice(start, start + PAGE_SIZE);
  }, [filteredMedicines, currentPage]);

  const handleExportCsv = () => {
    const header = ['Item Name', 'Category', 'Strength', 'Pack Size', 'Stock Qty', 'MRP', 'Status'];
    const rows = filteredMedicines.map((m) => {
      const stock = m.total_stock || 0;
      const status = stock <= 0 ? 'Out of stock' : m.is_low_stock ? 'Low stock' : 'In stock';
      return [
        `"${m.name.replace(/"/g, '""')}"`,
        `"${m.category}"`,
        `"${m.strength}"`,
        `"${m.unit_pack_size}"`,
        stock,
        m.mrp.toFixed(2),
        status,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drrk_inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveMedicine = async (data: Partial<Medicine>) => {
    const res = await saveMedicine(data, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    if (res.success) await loadData();
    return res;
  };

  const handleDeleteMedicine = async (id: string) => {
    await softDeleteMedicine(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    await loadData();
  };

  const handleSaveBatch = async (data: Partial<Batch>) => {
    const res = await saveBatch(data, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    if (res.success) await loadData();
    return res;
  };

  const handleDeleteBatch = async (id: string) => {
    await softDeleteBatch(id, { id: user?.id || 'unknown', name: user?.full_name || 'Staff' });
    await loadData();
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Row 1: 3 Summary KPIs (Horizontal Snap-Scroll on Mobile) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-3 sm:overflow-visible">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className="min-w-[76%] sm:min-w-0 snap-start bg-white rounded-2xl border border-gray-200/70 p-4 sm:p-5 shadow-2xs flex items-center justify-between text-left hover:border-[#132A24]/30 transition"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#F5F7F6] text-[#132A24] flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">Total Products</p>
              <p className="text-2xl font-black text-[#132A24] font-mono">
                {metrics.totalProducts}
                <span className="text-xs font-normal text-gray-400 ml-1.5">
                  ({metrics.totalUnits.toLocaleString('en-IN')} units)
                </span>
              </p>
            </div>
          </div>
          <MoreVertical className="w-4 h-4 text-gray-300" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'LOW_STOCK' ? 'ALL' : 'LOW_STOCK')}
          className={`min-w-[76%] sm:min-w-0 snap-start bg-white rounded-2xl border p-4 sm:p-5 shadow-2xs flex items-center justify-between text-left transition ${
            statusFilter === 'LOW_STOCK' ? 'border-amber-400 ring-2 ring-amber-200' : 'border-gray-200/70'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">Low Stock Items</p>
              <p className="text-2xl font-black text-[#132A24] font-mono">{metrics.lowStock}</p>
            </div>
          </div>
          <MoreVertical className="w-4 h-4 text-gray-300" />
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(statusFilter === 'OUT_OF_STOCK' ? 'ALL' : 'OUT_OF_STOCK')
          }
          className={`min-w-[76%] sm:min-w-0 snap-start bg-white rounded-2xl border p-4 sm:p-5 shadow-2xs flex items-center justify-between text-left transition ${
            statusFilter === 'OUT_OF_STOCK' ? 'border-rose-400 ring-2 ring-rose-200' : 'border-gray-200/70'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">Out of Stock</p>
              <p className="text-2xl font-black text-[#132A24] font-mono">{metrics.outOfStock}</p>
            </div>
          </div>
          <MoreVertical className="w-4 h-4 text-gray-300" />
        </button>
      </div>

      {/* Row 2: 8 Category Breakdown Cards (Image 2 style) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
        {CATEGORY_CARDS.map((cat) => {
          const Icon = cat.icon;
          const isSelected = selectedCategory === cat.key;
          const stat = metrics.catCounts[cat.key] || { items: 0, units: 0 };

          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => setSelectedCategory(isSelected ? 'ALL' : cat.key)}
              className={`min-w-[68%] sm:min-w-0 snap-start rounded-2xl p-4 text-left border transition flex flex-col justify-between ${
                isSelected
                  ? 'bg-gradient-to-br from-[#193B33] to-[#112621] text-white border-[#132A24] shadow-md'
                  : 'bg-white text-[#132A24] border-gray-200/70 hover:border-[#132A24]/30 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-bold ${
                    isSelected ? 'text-white/90' : 'text-gray-700'
                  }`}
                >
                  {cat.label}
                </span>
                <MoreVertical
                  className={`w-4 h-4 ${isSelected ? 'text-white/50' : 'text-gray-300'}`}
                />
              </div>

              <div className="flex items-end justify-between mt-3">
                <div>
                  <p className="text-2xl font-black font-mono leading-none">{stat.items}</p>
                  <div className="flex items-center gap-1.5 mt-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isSelected
                          ? 'bg-[#D9F378] text-[#132A24]'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {stat.units.toLocaleString('en-IN')} units
                    </span>
                  </div>
                </div>

                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-[#D9F378] text-[#132A24]'
                      : 'bg-[#F5F7F6] text-[#132A24]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Row 3: Product List Table Card */}
      <div className="bg-white rounded-2xl border border-gray-200/70 shadow-2xs overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-gray-100">
          <div className="relative flex-1 min-w-[160px] max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products..."
              className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F5F7F6] border border-gray-200/70 text-xs text-[#132A24] focus:outline-hidden focus:ring-2 focus:ring-[#D9F378]"
            />
          </div>

          <div className="flex items-center gap-2">
            {canEditInventory && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMedicineForEdit(null);
                  setIsAddEditModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-[#D9F378] hover:bg-[#CBE961] text-[#132A24] text-xs font-extrabold transition shadow-2xs"
                title="Add New Medicine"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Add New Product</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowFiltersBar((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-bold transition ${
                showFiltersBar || statusFilter !== 'ALL' || selectedCategory !== 'ALL'
                  ? 'bg-[#132A24] text-white border-[#132A24]'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
              title="Filters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-bold transition"
              title="Export CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="hidden md:block px-3 py-2 rounded-full border border-gray-200 bg-white text-xs font-bold text-gray-700 focus:outline-hidden"
            >
              <option value="NAME">Sort: A – Z</option>
              <option value="STOCK_DESC">Stock: High → Low</option>
              <option value="STOCK_ASC">Stock: Low → High</option>
              <option value="MRP_DESC">MRP: High → Low</option>
            </select>
          </div>
        </div>

        {/* Expandable Quick Status Filter Strip */}
        {(showFiltersBar || statusFilter !== 'ALL' || selectedCategory !== 'ALL') && (
          <div className="px-4 py-2.5 bg-[#F5F7F6] border-b border-gray-100 flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                { k: 'ALL', l: 'All' },
                { k: 'IN_STOCK', l: 'In Stock' },
                { k: 'LOW_STOCK', l: 'Low Stock' },
                { k: 'OUT_OF_STOCK', l: 'Out of Stock' },
                { k: 'EXPIRING_SOON', l: 'Expiring <90d' },
                { k: 'RX_ONLY', l: 'Rx Only' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setStatusFilter(opt.k)}
                className={`px-3 py-1 rounded-full font-bold transition ${
                  statusFilter === opt.k
                    ? 'bg-[#132A24] text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                {opt.l}
              </button>
            ))}

            {(selectedCategory !== 'ALL' || statusFilter !== 'ALL' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className="ml-auto text-xs font-bold text-rose-600 hover:underline"
              >
                Reset Filters
              </button>
            )}
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="p-12 text-center text-gray-400 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#132A24]" />
            Loading 318 Stock Register items...
          </div>
        ) : paginatedMedicines.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Package className="w-9 h-9 text-gray-300 mx-auto" />
            <p className="text-sm font-bold text-gray-700">No products match your filters</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EFF2F1] text-gray-600 font-bold uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Product ID</th>
                  <th className="px-4 py-3">Product Name</th>
                  <th className="px-4 py-3 hidden md:table-cell">Category</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Unit MRP</th>
                  <th className="px-4 py-3 hidden sm:table-cell">Expiry Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedMedicines.map((med) => {
                  const batch = med.batches?.[0];
                  const stock = med.total_stock || 0;
                  const statusLabel =
                    stock <= 0 ? 'Out of stock' : med.is_low_stock ? 'Low stock' : 'In stock';
                  const statusClass =
                    stock <= 0
                      ? 'bg-rose-100 text-rose-700'
                      : med.is_low_stock
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800';

                  return (
                    <tr
                      key={med.id}
                      onClick={() => setSelectedMedicineForDetail(med)}
                      className="hover:bg-[#F5F7F6]/80 transition cursor-pointer"
                    >
                      <td className="px-4 py-3 font-mono text-gray-600 whitespace-nowrap">
                        {batch?.batch_number || `#${med.id.slice(-4)}`}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#132A24]">{med.name}</div>
                        <div className="text-[10px] text-gray-400">{med.unit_pack_size}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 hidden md:table-cell whitespace-nowrap">
                        {med.category}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#132A24] whitespace-nowrap">
                        {stock} Units
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#132A24] whitespace-nowrap">
                        {currencySymbol}{med.mrp.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-mono text-gray-500 hidden sm:table-cell whitespace-nowrap">
                        {batch?.expiry_date || '2028-06-30'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedMedicineForDetail(med)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-[#132A24] hover:bg-gray-100"
                            title="View Batches & Date-Wise Stock Ledger"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canEditInventory && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMedicineForEdit(med);
                                setIsAddEditModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-gray-500 hover:text-[#132A24] hover:bg-gray-100"
                              title="Edit Medicine"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Delete "${med.name}"?`)) {
                                  handleDeleteMedicine(med.id);
                                }
                              }}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-50"
                              title="Delete Medicine"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {!loading && filteredMedicines.length > 0 && (
          <div className="px-4 py-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-gray-500">
              Showing{' '}
              <strong className="text-[#132A24]">
                {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(currentPage * PAGE_SIZE, filteredMedicines.length)}
              </strong>{' '}
              out of <strong className="text-[#132A24]">{filteredMedicines.length}</strong>
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-600 disabled:opacity-40 hover:bg-gray-100"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                let pageNum = idx + 1;
                if (totalPages > 5 && currentPage > 3) {
                  pageNum = Math.min(totalPages - 4 + idx, totalPages);
                }
                if (pageNum < 1) pageNum = 1;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-7 h-7 rounded-lg text-xs font-bold transition ${
                      currentPage === pageNum
                        ? 'bg-[#132A24] text-white'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-600 disabled:opacity-40 hover:bg-gray-100"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {isAddEditModalOpen && (
        <AddEditMedicineModal
          isOpen={isAddEditModalOpen}
          onClose={() => setIsAddEditModalOpen(false)}
          onSaved={() => {
            loadData();
            setIsAddEditModalOpen(false);
          }}
          medicine={selectedMedicineForEdit}
          suppliers={suppliers}
          onSaveMedicine={handleSaveMedicine}
        />
      )}

      {selectedMedicineForDetail && (
        <MedicineDetailModal
          isOpen={Boolean(selectedMedicineForDetail)}
          onClose={() => setSelectedMedicineForDetail(null)}
          medicine={selectedMedicineForDetail}
          suppliers={suppliers}
          onRefresh={loadData}
          onEditMedicine={(med) => {
            setSelectedMedicineForDetail(null);
            setSelectedMedicineForEdit(med);
            setIsAddEditModalOpen(true);
          }}
          onDeleteMedicine={handleDeleteMedicine}
          onSaveBatch={handleSaveBatch}
          onDeleteBatch={handleDeleteBatch}
        />
      )}
    </div>
  );
}
