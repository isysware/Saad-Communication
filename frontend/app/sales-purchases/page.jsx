'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  RotateCcw, Eye, ArrowDownLeft, ArrowUpRight, Ban, Wallet,
  CreditCard, DollarSign, CheckCircle2, Clock, Filter, RefreshCw
} from 'lucide-react';
import api from '../../services/api';
import Icon from '../../components/common/Icon';
import { TableRowSkeleton } from '../../components/common/Skeleton';
import { useToast } from '../../components/common/Toast';
import { useAuth } from '../../context/AuthContext';

const InvoicePreviewModal = dynamic(() => import('../../components/modules/invoice/InvoicePreviewModal'), { ssr: false });
const VendorReturnModal = dynamic(() => import('../../components/modules/inventory/VendorReturnModal'), { ssr: false });
const SalesReturnModal = dynamic(() => import('../../components/modules/pos/SalesReturnModal'), { ssr: false });
const CashDrawerModal = dynamic(() => import('../../components/modules/pos/CashDrawerModal'), { ssr: false });
const RecordPaymentModal = dynamic(() => import('../../components/modules/accounts/RecordPaymentModal'), { ssr: false });

function money(v) {
  const num = parseFloat(v || 0);
  return 'PKR ' + num.toLocaleString('en-PK', { maximumFractionDigits: 2 });
}

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: '2-digit' });
}

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });
}

export default function SalesPurchasesPage() {
  const { role, effectiveRole } = useAuth();
  const { toast } = useToast();
  const currentRole = effectiveRole || role;
  const isAdmin = currentRole === 'admin' || currentRole === 'super_admin';

  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState({
    grossSales: 0,
    grossPurchases: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    totalRefunded: 0,
    totalTransactions: 0,
    distinctInvoicesCount: 0
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [transactionTypeFilter, setTransactionTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [vendorReturnProduct, setVendorReturnProduct] = useState(null);
  const [salesReturnInvoice, setSalesReturnInvoice] = useState(null);
  const [isCashDrawerOpen, setIsCashDrawerOpen] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState(null);

  // Search debounce
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [typeFilter, transactionTypeFilter, statusFilter, fromDate, toDate]);

  const loadInvoices = useCallback((isManualRefresh = false) => {
    setLoading(true);
    let url = `/invoices?page=${page}&limit=25&`;
    if (debouncedSearch) url += `search=${encodeURIComponent(debouncedSearch)}&`;
    if (typeFilter) url += `type=${encodeURIComponent(typeFilter)}&`;
    if (transactionTypeFilter) url += `transactionType=${encodeURIComponent(transactionTypeFilter)}&`;
    if (statusFilter) url += `status=${encodeURIComponent(statusFilter)}&`;
    if (fromDate) url += `from=${encodeURIComponent(fromDate)}&`;
    if (toDate) url += `to=${encodeURIComponent(toDate)}&`;
    if (isManualRefresh) url += `_t=${Date.now()}&`;

    api.get(url, { noCache: isManualRefresh })
      .then(res => {
        if (res.success) {
          setInvoices(res.data || []);
          if (res.summary) setSummary(res.summary);
          if (res.pagination) setPagination(res.pagination);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [page, debouncedSearch, typeFilter, transactionTypeFilter, statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleOpenInvoice = async (invoiceId) => {
    try {
      const res = await api.get(`/invoices/${invoiceId}`);
      if (res.success) setPreviewInvoice(res.data);
    } catch (err) {
      toast(err.message || 'Error fetching invoice details', 'error');
    }
  };

  const handleVoidSale = (invOrId) => {
    const id = typeof invOrId === 'object' && invOrId !== null ? (invOrId.invoiceId || invOrId.id) : invOrId;
    const found = invoices.find(i => (i.invoiceId || i.id) === id);
    if (found) {
      setSalesReturnInvoice({
        ...found,
        id: found.invoiceId || found.id,
        invoiceNo: found.invoiceNo,
        total: found.originalTotal || found.billingAmount || found.total,
        paid: found.paid,
        balance: found.currentOutstanding || found.balance
      });
    } else if (previewInvoice) {
      setSalesReturnInvoice(previewInvoice);
    }
  };

  const handleOpenVendorReturn = async (inv) => {
    try {
      const invId = inv.invoiceId || inv.id;
      let fullInv = inv;
      if (!fullInv.items || fullInv.items.length === 0) {
        const res = await api.get(`/invoices/${invId}`);
        if (res.success) fullInv = res.data;
      }

      const item = fullInv.items && fullInv.items[0];
      const prodObj = {
        id: item?.productId || fullInv.id,
        code: item?.productCode || item?.code || fullInv.invoiceNo,
        brand: item?.name || fullInv.partyName,
        model: item?.description || '',
        productName: item?.name || 'Purchased Item',
        costPrice: item?.rate || item?.unitPrice || fullInv.originalTotal || fullInv.total,
        cost_price: item?.rate || item?.unitPrice || fullInv.originalTotal || fullInv.total,
        currentStock: item?.quantity || 1,
        vendorId: fullInv.partyId,
        vendorName: fullInv.partyName,
        purchaseInvoiceNo: fullInv.invoiceNo
      };

      setVendorReturnProduct(prodObj);
    } catch (err) {
      toast('Could not prepare return data', 'error');
    }
  };

  const handleClearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setTypeFilter('');
    setTransactionTypeFilter('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <>
      {/* Top Financial KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 14 }}>
        <div style={{ padding: '14px 16px', background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <ArrowUpRight size={14} style={{ color: '#059669' }} /> Total Gross Sales (Billing)
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: '#059669' }}>
            {money(summary.grossSales)}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>
            Original sale billings in filtered period
          </div>
        </div>

        <div style={{ padding: '14px 16px', background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <DollarSign size={14} style={{ color: '#2563eb' }} /> Total Collected Cash / Bank
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: '#2563eb' }}>
            {money(summary.totalCollected)}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>
            Initial + subsequent remaining collections
          </div>
        </div>

        <div style={{ padding: '14px 16px', background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={14} style={{ color: '#d97706' }} /> Current Outstanding
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: summary.totalOutstanding > 0 ? '#dc2626' : '#059669' }}>
            {money(summary.totalOutstanding)}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>
            Canonical deduplicated unpaid balance
          </div>
        </div>

        <div style={{ padding: '14px 16px', background: 'var(--card-bg, #fff)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <RotateCcw size={14} style={{ color: '#dc2626' }} /> Refunded / Voided
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: '#dc2626' }}>
            {money(summary.totalRefunded)}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>
            Voided invoices & returns in period
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 0 }}>
        <div className="panel-head" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <div className="toolbar" style={{ width: '100%', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="input search"
              style={{ maxWidth: 240 }}
              placeholder="Search invoice #, customer, receipt, staff..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <select
              className="select"
              style={{ width: 155 }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="">All Invoice Types</option>
              <option value="Sales Invoice">Sales Invoices</option>
              <option value="Vendor Purchase">Vendor Purchases</option>
              <option value="Customer Purchase">Customer Purchases</option>
              <option value="Exchange Invoice">Exchange Invoices</option>
              <option value="Repair Invoice">Repair Invoices</option>
            </select>

            <select
              className="select"
              style={{ width: 175 }}
              value={transactionTypeFilter}
              onChange={(e) => setTransactionTypeFilter(e.target.value)}
            >
              <option value="">All Transaction Rows</option>
              <option value="Original Sale">Original Sales / Bills Only</option>
              <option value="Remaining Collection">Remaining Collections Only</option>
            </select>

            <select
              className="select"
              style={{ width: 140 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial / Udhar</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Voided">Voided / Refunded</option>
            </select>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input
                className="input"
                type="date"
                style={{ width: 135 }}
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="Filter by Transaction Date (From)"
              />
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>to</span>
              <input
                className="input"
                type="date"
                style={{ width: 135 }}
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                title="Filter by Transaction Date (To)"
              />
            </div>

            {(search || typeFilter || transactionTypeFilter || statusFilter || fromDate || toDate) && (
              <button
                type="button"
                className="btn small"
                onClick={handleClearFilters}
                title="Clear all filters"
                style={{ fontSize: 11 }}
              >
                Clear
              </button>
            )}

            <button
              type="button"
              className="btn small"
              onClick={() => loadInvoices(true)}
              title="Refresh Transaction Registry"
              style={{ padding: '6px 10px' }}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>

            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '6px 14px', whiteSpace: 'nowrap' }}
                onClick={() => setIsCashDrawerOpen(true)}
              >
                <Wallet size={14} /> + Cash Drawer
              </button>
            </div>
          </div>
        </div>

        <div className="panel-body" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ minWidth: 170 }}>Invoice # & Transaction</th>
                  <th style={{ minWidth: 125 }}>Date & Time</th>
                  <th style={{ minWidth: 140 }}>Customer / Party</th>
                  <th style={{ minWidth: 110 }}>Staff / Collector</th>
                  <th style={{ textAlign: 'right', minWidth: 110 }}>Billing (PKR)</th>
                  <th style={{ textAlign: 'right', minWidth: 120 }}>Collected (PKR)</th>
                  <th style={{ textAlign: 'right', minWidth: 120 }}>Current Outstanding</th>
                  <th style={{ minWidth: 95 }}>Status</th>
                  <th style={{ textAlign: 'center', minWidth: 120 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <TableRowSkeleton cols={9} rows={8} />
                ) : invoices.length > 0 ? (
                  invoices.map((inv) => {
                    const isCollection = !inv.isOriginal;
                    const hasOutstanding = inv.currentOutstanding > 0.005 && !inv.isVoided;

                    return (
                      <tr
                        key={inv.id}
                        style={{
                          cursor: 'pointer',
                          opacity: inv.isVoided ? 0.72 : 1,
                          background: isCollection ? 'rgba(236, 253, 245, 0.25)' : 'transparent'
                        }}
                        onClick={() => handleOpenInvoice(inv.invoiceId || inv.id)}
                      >
                        {/* 1. Invoice # & Transaction Badge */}
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13, color: 'var(--text)' }}>
                              {inv.invoiceNo || inv.invoice_no || inv.id}
                            </strong>
                            {inv.isOriginal ? (
                              <span
                                className="badge"
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  border: '1px solid #bfdbfe',
                                  padding: '1px 6px'
                                }}
                              >
                                Original Sale
                              </span>
                            ) : (
                              <span
                                className="badge"
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  background: '#ecfdf5',
                                  color: '#047857',
                                  border: '1px solid #a7f3d0',
                                  padding: '1px 6px'
                                }}
                              >
                                Remaining Collection
                              </span>
                            )}
                          </div>
                          {inv.receiptNo && (
                            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span>Receipt:</span>
                              <strong style={{ color: '#047857', fontFamily: 'monospace' }}>{inv.receiptNo}</strong>
                            </div>
                          )}
                          <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                            {inv.type}
                          </div>
                        </td>

                        {/* 2. Date & Time (Actual Transaction Date) */}
                        <td>
                          <div style={{ fontWeight: 600 }}>{fmtDate(inv.transactionDate || inv.date)}</div>
                          <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                            {fmtTime(inv.transactionAt || inv.createdAt)}
                          </div>
                        </td>

                        {/* 3. Customer / Party Name */}
                        <td>
                          <div style={{ fontWeight: 700 }}>{inv.partyName || inv.party_name || 'Walk-in'}</div>
                          {inv.contact && (
                            <div style={{ fontSize: 10, color: 'var(--muted)' }}>{inv.contact}</div>
                          )}
                        </td>

                        {/* 4. Staff / Collector */}
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {inv.collectorName || inv.createdByName || 'Admin'}
                          </div>
                          {isCollection && (
                            <div style={{ fontSize: 9.5, color: '#047857', fontWeight: 600 }}>Collector</div>
                          )}
                        </td>

                        {/* 5. Billing (PKR) (0 for Remaining Collection) */}
                        <td style={{ textAlign: 'right' }}>
                          {isCollection ? (
                            <span style={{ color: 'var(--muted)', fontWeight: 600, fontSize: 12 }}>
                              PKR 0.00
                            </span>
                          ) : inv.isVoided ? (
                            <span style={{ textDecoration: 'line-through', color: 'var(--muted)', fontSize: 12 }}>
                              {money(inv.billingAmount || inv.total)}
                            </span>
                          ) : (
                            <strong style={{ fontSize: 13 }}>
                              {money(inv.billingAmount || inv.total)}
                            </strong>
                          )}
                        </td>

                        {/* 6. Collected (PKR) (Actual Installment Paid) */}
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ fontSize: 13, color: '#059669' }}>
                            {money(inv.collectedAmount ?? inv.paid)}
                          </strong>
                          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>
                            {inv.paymentMethod || 'Cash'}
                          </div>
                        </td>

                        {/* 7. Current Outstanding (PKR) */}
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ fontSize: 13, color: inv.currentOutstanding > 0.005 ? '#dc2626' : '#059669' }}>
                            {money(inv.currentOutstanding ?? inv.balance)}
                          </strong>
                        </td>

                        {/* 8. Status */}
                        <td>
                          {inv.isVoided ? (
                            <span className="badge danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                              <RotateCcw size={10} /> VOIDED
                            </span>
                          ) : (
                            <span className={`badge ${
                              inv.paymentStatus === 'Paid' || inv.status === 'PAID'
                                ? 'success'
                                : (inv.paymentStatus === 'Partial' || inv.status === 'PARTIALLY_PAID' ? 'warning' : 'danger')
                            }`} style={{ fontSize: 10, fontWeight: 700 }}>
                              {inv.status || (inv.paymentStatus === 'Partial' ? 'PARTIALLY_PAID' : (inv.paymentStatus || 'UNPAID').toUpperCase())}
                            </span>
                          )}
                        </td>

                        {/* 9. Actions */}
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn small"
                              style={{ padding: '3px 7px' }}
                              onClick={() => handleOpenInvoice(inv.invoiceId || inv.id)}
                              title="View & Print Official Slip"
                            >
                              <Eye size={13} />
                            </button>

                            {hasOutstanding && (
                              <button
                                type="button"
                                className="btn small"
                                style={{
                                  padding: '3px 8px',
                                  fontSize: 10.5,
                                  background: '#059669',
                                  color: '#fff',
                                  borderColor: '#059669',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3
                                }}
                                onClick={() => {
                                  setPaymentInvoice({
                                    id: inv.invoiceId || inv.id,
                                    invoiceId: inv.invoiceId || inv.id,
                                    invoiceNo: inv.invoiceNo,
                                    partyName: inv.partyName,
                                    remaining: inv.currentOutstanding,
                                    amount: inv.originalTotal || inv.billingAmount || inv.total,
                                    type: inv.type?.includes('Purchase') ? 'Vendor Payable' : 'Customer Receivable',
                                    isInvoicePayment: true
                                  });
                                }}
                                title="Collect Remaining Outstanding Installment"
                              >
                                + Collect
                              </button>
                            )}

                            {inv.type === 'Vendor Purchase' && !inv.isVoided && (
                              <button
                                type="button"
                                className="btn small soft"
                                style={{ padding: '3px 7px', color: '#dc2626' }}
                                onClick={() => handleOpenVendorReturn(inv)}
                                title="Return / Refund to Vendor"
                              >
                                <RotateCcw size={13} />
                              </button>
                            )}

                            {(inv.type === 'Sales Invoice' || inv.type === 'Customer Purchase' || inv.type === 'Exchange Invoice' || inv.type === 'Product Exchange') && !inv.isVoided && isAdmin && (
                              <button
                                type="button"
                                className="btn small soft"
                                style={{ padding: '3px 7px', color: '#dc2626' }}
                                onClick={() => handleVoidSale(inv.invoiceId || inv.id)}
                                title={inv.type === 'Customer Purchase' ? 'Void / Revert Buyback' : inv.type?.includes('Exchange') ? 'Void / Revert Exchange' : 'Void / Sales Return'}
                              >
                                <Ban size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)' }}>
                      No transaction or collection records found matching your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Server-Side Pagination Footer */}
          {pagination.total > 0 && (
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 16px',
              borderTop: '1px solid var(--border)',
              background: 'var(--card-bg, #fff)',
              flexWrap: 'wrap',
              gap: 8
            }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Showing <strong>{Math.min((pagination.page - 1) * pagination.limit + 1, pagination.total)}</strong> - <strong>{Math.min(pagination.page * pagination.limit, pagination.total)}</strong> of <strong>{pagination.total}</strong> transaction records ({summary.distinctInvoicesCount || 0} distinct invoices)
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn small"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage(prev => Math.max(1, prev - 1))}
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  Previous
                </button>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '0 8px' }}>
                  Page {pagination.page} of {pagination.totalPages || 1}
                </span>
                <button
                  type="button"
                  className="btn small"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage(prev => Math.min(pagination.totalPages, prev + 1))}
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Invoice Full Detail & PDF Slip Modal */}
      <InvoicePreviewModal
        isOpen={!!previewInvoice}
        onClose={() => setPreviewInvoice(null)}
        invoice={previewInvoice}
        onVoidSale={isAdmin ? handleVoidSale : null}
        onVendorReturn={handleOpenVendorReturn}
      />

      {/* Collect Remaining Installment Modal */}
      {paymentInvoice && (
        <RecordPaymentModal
          isOpen={!!paymentInvoice}
          onClose={() => setPaymentInvoice(null)}
          account={paymentInvoice}
          onSuccess={() => {
            setPaymentInvoice(null);
            loadInvoices(true);
          }}
        />
      )}

      {/* Vendor Return Modal integration in Sales & Purchases */}
      {vendorReturnProduct && (
        <VendorReturnModal
          isOpen={!!vendorReturnProduct}
          onClose={() => setVendorReturnProduct(null)}
          product={vendorReturnProduct}
          onSuccess={() => {
            setVendorReturnProduct(null);
            setPreviewInvoice(null);
            loadInvoices(true);
          }}
        />
      )}

      {/* Customer Sales Return Modal */}
      {salesReturnInvoice && (
        <SalesReturnModal
          isOpen={!!salesReturnInvoice}
          onClose={() => setSalesReturnInvoice(null)}
          invoice={salesReturnInvoice}
          onSuccess={() => {
            setSalesReturnInvoice(null);
            setPreviewInvoice(null);
            loadInvoices(true);
          }}
        />
      )}

      {/* Cash Drawer & Counter Top-up Modal */}
      <CashDrawerModal
        isOpen={isCashDrawerOpen}
        onClose={() => setIsCashDrawerOpen(false)}
      />
    </>
  );
}
