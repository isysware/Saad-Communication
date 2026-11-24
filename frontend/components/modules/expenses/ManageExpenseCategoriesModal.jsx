'use client';

import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Tag, Check, X, Edit2, Search, AlertCircle, RefreshCw } from 'lucide-react';
import Modal from '../../common/Modal';
import { useToast } from '../../common/Toast';
import api from '../../../services/api';

export default function ManageExpenseCategoriesModal({
  isOpen,
  onClose,
  selectedCategory = '',
  onSelectCategory,
  onCategoriesUpdated,
  zIndex = 1100
}) {
  const { toast } = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [newName, setNewName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Inline editing state
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await api.get('/categories/expense');
      if (res.success && Array.isArray(res.data)) {
        setCategories(res.data);
        if (onCategoriesUpdated) {
          onCategoriesUpdated(res.data);
        }
      }
    } catch (err) {
      console.error('Error fetching expense categories:', err);
      toast('Failed to load expense categories', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchCategories();
      setNewName('');
      setSearchTerm('');
      setEditingId(null);
      setEditingName('');
    }
  }, [isOpen]);

  const handleAddCategory = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      toast('Please enter a category name', 'error');
      return;
    }

    // Client-side quick duplicate check
    if (categories.some(c => (c.name || '').toLowerCase() === cleanName.toLowerCase())) {
      toast(`Category "${cleanName}" already exists!`, 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/categories/expense', { name: cleanName });
      if (res.success && res.data) {
        toast(`Expense category "${res.data.name}" added successfully!`);
        setNewName('');
        await fetchCategories();

        if (onSelectCategory) {
          onSelectCategory(res.data.name);
        }
      }
    } catch (err) {
      toast(err.message || 'Error adding expense category', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (cat) => {
    setEditingId(cat.id);
    setEditingName(cat.name);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingName('');
  };

  const handleSaveEdit = async (catId) => {
    const cleanName = editingName.trim();
    if (!cleanName) {
      toast('Category name cannot be empty', 'error');
      return;
    }

    // Check duplicate
    if (categories.some(c => c.id !== catId && (c.name || '').toLowerCase() === cleanName.toLowerCase())) {
      toast(`Category "${cleanName}" already exists!`, 'warning');
      return;
    }

    setSavingEdit(true);
    try {
      const res = await api.put(`/categories/expense/${catId}`, { name: cleanName });
      if (res.success) {
        toast('Category updated successfully!');
        setEditingId(null);
        setEditingName('');
        await fetchCategories();
      }
    } catch (err) {
      toast(err.message || 'Error updating category', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (cat.expense_count > 0) {
      toast(`Cannot delete "${cat.name}": ${cat.expense_count} recorded expenses reference it.`, 'warning');
      return;
    }

    if (!confirm(`Are you sure you want to delete category "${cat.name}"?`)) return;

    setDeletingId(cat.id);
    try {
      const res = await api.delete(`/categories/expense/${cat.id}`);
      if (res.success) {
        toast(`Category "${cat.name}" deleted successfully.`);
        await fetchCategories();
      }
    } catch (err) {
      toast(err.message || 'Error deleting category', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredCategories = categories.filter(c =>
    (c.name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Expense Categories"
      subtitle="Manage custom operating expense categories for your shop"
      zIndex={zIndex}
      wide={false}
      footer={
        <div className="flex justify-between items-center w-full">
          <span className="text-xs text-slate-500">
            Total {categories.length} categories available
          </span>
          <button type="button" className="btn primary px-4 py-1.5 text-xs" onClick={onClose}>
            Done
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Quick Add Form */}
        <form onSubmit={handleAddCategory} className="bg-slate-50/80 border border-slate-200/90 rounded-xl p-3 shadow-xs">
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            + Add New Expense Category
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
              placeholder="e.g. Courier, Generator Fuel, Shop Tea, Marketing..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={submitting}
              autoFocus
            />
            <button
              type="submit"
              disabled={submitting || !newName.trim()}
              className="btn primary px-3.5 py-2 text-xs font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1 shadow-sm transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              {submitting ? 'Adding...' : 'Add'}
            </button>
          </div>
        </form>

        {/* Search & Header */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter categories..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input w-full text-xs pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-white outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={fetchCategories}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition-colors"
            title="Refresh list"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>

        {/* Categories List */}
        <div className="border border-slate-200/90 rounded-xl overflow-hidden max-h-[340px] overflow-y-auto divide-y divide-slate-100">
          {loading && categories.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading categories...</div>
          ) : filteredCategories.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              {searchTerm ? 'No matching categories found' : 'No expense categories yet'}
            </div>
          ) : (
            filteredCategories.map((cat) => {
              const isSelected = selectedCategory && selectedCategory.toLowerCase() === (cat.name || '').toLowerCase();
              const isEditing = editingId === cat.id;

              return (
                <div
                  key={cat.id}
                  className={`p-2.5 px-3 flex items-center justify-between gap-2 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="input text-xs px-2 py-1 flex-1 rounded border border-blue-400 bg-white outline-none"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit(cat.id);
                          if (e.key === 'Escape') handleCancelEdit();
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(cat.id)}
                        disabled={savingEdit}
                        className="p-1 rounded text-emerald-600 hover:bg-emerald-50 border border-emerald-200"
                        title="Save rename"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="p-1 rounded text-slate-400 hover:bg-slate-100 border border-slate-200"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className={`text-xs font-semibold truncate ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>
                          {cat.name}
                        </span>
                        {cat.expense_count > 0 ? (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                            {cat.expense_count} {cat.expense_count === 1 ? 'expense' : 'expenses'}
                          </span>
                        ) : (
                          <span className="text-[10px] font-normal text-slate-400 shrink-0">
                            Unused
                          </span>
                        )}
                        {isSelected && (
                          <span className="text-[10px] font-bold text-blue-600 bg-blue-100/70 px-1.5 py-0.2 rounded shrink-0">
                            Selected
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {onSelectCategory && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectCategory(cat.name);
                              onClose();
                            }}
                            className="px-2 py-0.8 text-[11px] font-semibold rounded bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 transition-colors"
                          >
                            Select
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartEdit(cat)}
                          className="p-1 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
                          title="Rename Category"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          disabled={deletingId === cat.id}
                          className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors disabled:opacity-40"
                          title={cat.expense_count > 0 ? 'Referenced by expenses (cannot delete)' : 'Delete category'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}

