/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect } from 'react';
import PageLayout from './PageLayout';
import { 
  Search, 
  Plus, 
  Minus, 
  ShoppingBag, 
  Trash2, 
  Utensils,
  Lock,
  ArrowRight,
  ArrowLeft
} from 'lucide-react';
import { MenuItem, Order, OrderType, Category, InventoryItem } from '../types';
import { INITIAL_MENU_ITEMS } from '../data';
import { formatOrderNumberDisplay } from '../lib/orderSeriesUtils';

interface OrdersProps {
  menuItems: MenuItem[];
  inventoryItems: InventoryItem[];
  orders: Order[];
  onAddOrderToKitchen: (orderData: {
    type: OrderType;
    tableNo?: string;
    items: { menuItem: MenuItem; quantity: number }[];
    customerName?: string;
    customerPhone?: string;
    deliveryAddress?: string;
    landmark?: string;
    pickupTime?: string;
  }) => void;
  onShowToast: (msg: string) => void;
  settings?: any;
  onNavigateToTab?: (tab: any) => void;
}

const TABLES = ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5'];

const CATEGORY_CHIPS = [
  { value: 'All' as const, label: 'All Dishes', dot: '⚪' },
  { value: 'Veg' as const, label: 'Veg', dot: '🟢' },
  { value: 'Non-Veg' as const, label: 'Non-Veg', dot: '🔴' },
  { value: 'Drinks' as const, label: 'Drinks', dot: '🔵' },
  { value: 'Desserts' as const, label: 'Desserts', dot: '🟣' },
];

// Premium Dish Card Image with fallback state
function DishCardImage({ src, name }: { src?: string; name: string }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#F1F5F9] text-gray-400 select-none">
        <span className="text-3xl filter drop-shadow-sm animate-pulse">🍽️</span>
        <span className="text-[10px] uppercase font-[705] mt-1.5 text-gray-500 tracking-wider">No Image Available</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      onError={() => setHasError(true)}
      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-106"
      referrerPolicy="no-referrer"
    />
  );
}

// Map categories to standard badge colors / dots
const getCategoryBadgeDetails = (category: string) => {
  const cleanCat = category.trim().toLowerCase();
  if (cleanCat === 'veg') {
    return { dot: '🟢', text: 'VEG', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (cleanCat === 'non-veg' || cleanCat === 'nonveg') {
    return { dot: '🔴', text: 'NON-VEG', bg: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  if (cleanCat === 'drinks' || cleanCat === 'beverages') {
    return { dot: '🔵', text: 'DRINKS', bg: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  if (cleanCat === 'desserts' || cleanCat === 'dessert') {
    return { dot: '🟣', text: 'DESSERTS', bg: 'bg-purple-50 text-purple-700 border-purple-200' };
  }
  return { dot: '⚪', text: category.toUpperCase(), bg: 'bg-gray-50 text-gray-700 border-gray-200' };
};

export const isDishStockAvailable = (dish: MenuItem, inventoryItems: InventoryItem[], portion: 'Half' | 'Full', requestedQty: number = 1): { available: boolean; reason?: string } => {
  let recipe = dish.recipe;
  if (!recipe || recipe.length === 0) {
    const seedItem = INITIAL_MENU_ITEMS.find(m => m.id === dish.id || m.name.toLowerCase() === dish.name.toLowerCase());
    if (seedItem && seedItem.recipe) {
      recipe = seedItem.recipe;
    }
  }

  if (!recipe || recipe.length === 0) return { available: true };

  for (const rec of recipe) {
    const invItem = inventoryItems.find(i => i.id === rec.inventoryItemId);
    if (!invItem) {
      return { available: false, reason: `Missing ${rec.inventoryItemId}` };
    }
    const multiplier = portion === 'Half' ? 0.5 : 1.0;
    const requiredAmount = rec.amount * multiplier * requestedQty;
    if (invItem.quantity < requiredAmount) {
      return { available: false, reason: `Low ${invItem.name} (${invItem.quantity}${invItem.unit} left)` };
    }
  }

  return { available: true };
};

export default function Orders({ menuItems, inventoryItems, orders, onAddOrderToKitchen, onShowToast, settings, onNavigateToTab }: OrdersProps) {
  const currencySymbol = settings?.prefCurrency || '₹';
  
  // Safe resolution of tax settings
  const taxPercentage = settings?.gstTax?.gstRate !== undefined 
    ? settings.gstTax.gstRate 
    : 0;
    
  const taxEnabled = settings?.gstTax?.taxEnabled !== undefined 
    ? settings.gstTax.taxEnabled 
    : false;

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>('All');
  const [selectedTableFilter, setSelectedTableFilter] = useState<string>('Table 1');

  // Active Ticket States
  const [selectedType, setSelectedType] = useState<OrderType>('Dine-In');
  const [selectedTable, setSelectedTable] = useState<string>('Table 1');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const discountPercent = 0;

  // Cart Local State
  const [cart, setCart] = useState<Record<string, { menuItem: MenuItem; quantity: number }>>({});
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);

  // Intercept Android hardware back button when mobile cart drawer is open
  useEffect(() => {
    const onBack = (e: Event) => {
      if (isMobileCartOpen) {
        e.preventDefault();
        setIsMobileCartOpen(false);
      }
    };
    window.addEventListener('orderpoint:android-back', onBack);
    return () => window.removeEventListener('orderpoint:android-back', onBack);
  }, [isMobileCartOpen]);

  // Dynamic Table Status Logic: Available (Green), Occupied (Orange)
  const dynamicTables = useMemo(() => {
    if (settings?.tables && Array.isArray(settings.tables) && settings.tables.length > 0) {
      return settings.tables.map((t: any) => t.name);
    }
    return ['Table 01', 'Table 02', 'Table 03', 'Table 04', 'Table 05', 'Table 06', 'Table 07', 'Table 08'];
  }, [settings]);

  const normalizeTbl = (t?: string) => {
    if (!t) return '';
    return t.toLowerCase().replace(/\s+/g, '').replace(/^table0?/, 'table');
  };

  const tableStatuses = useMemo(() => {
    const statuses: Record<string, 'Available' | 'Occupied'> = {};
    dynamicTables.forEach(table => {
      const targetNorm = normalizeTbl(table);
      const activeOrderForTable = orders.find(o => {
        if (!o.tableNo) return false;
        if (o.status === 'Completed' || o.status === 'Delivered' || o.status === 'Cancelled' || o.isPaid) return false;
        return normalizeTbl(o.tableNo) === targetNorm;
      });
      if (activeOrderForTable) {
        statuses[table] = 'Occupied';
      } else {
        statuses[table] = 'Available';
      }
    });
    return statuses;
  }, [orders, dynamicTables]);

  // Is checked table seat currently locked?
  const isTableLocked = useMemo(() => {
    if (selectedType !== 'Dine-In') return false;
    return tableStatuses[selectedTable] === 'Occupied';
  }, [selectedType, selectedTable, tableStatuses]);

  // Auto-switch to the first available table when the current table becomes occupied or empty
  useEffect(() => {
    if (selectedType === 'Dine-In') {
      const isCurrentOccupied = tableStatuses[selectedTable] === 'Occupied';
      if (isCurrentOccupied || !selectedTable) {
        const firstAvailable = dynamicTables.find(t => tableStatuses[t] === 'Available');

        if (firstAvailable) {
          setSelectedTable(firstAvailable);
          setSelectedTableFilter(firstAvailable);
        } else {
          // If all tables are occupied, fall back to the first table
          setSelectedTable(dynamicTables[0] || 'Table 1');
          setSelectedTableFilter(dynamicTables[0] || 'Table 1');
        }
      }
    }
  }, [tableStatuses, selectedType, selectedTable, dynamicTables]);

  // Dynamic Statistics
  const stats = useMemo(() => {
    const active = orders.filter(o => o.status !== 'Completed' && o.status !== 'Delivered').length;
    const occupied = Object.values(tableStatuses).filter(s => s !== 'Available').length;
    const revenue = orders
      .filter(o => o.status === 'Completed' || o.isPaid)
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    return {
      active,
      occupied,
      revenue
    };
  }, [orders, tableStatuses]);

  // Sync Top Table Filter choice with Active Table Selector automatically for speed POS entry
  const handleTableFilterChange = (val: string) => {
    setSelectedTableFilter(val);
    setSelectedTable(val);
  };

  // Instant Matching Orders Lookup based on Order Number, Table Number, or Customer Mobile
  const matchingOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const cleanNum = q.replace(/\D/g, '');
    return orders.filter(ord => {
      // Order number: OP-001, 001
      const ordNum = String(ord.orderNumber || '').toLowerCase();
      const ordNumMatch = ordNum.includes(q) || (cleanNum.length > 0 && ordNum.replace(/\D/g, '').includes(cleanNum));

      // Table number: Table 1, 1, T-1
      const tbl = String(ord.tableNo || '').toLowerCase();
      const tableMatch = tbl.includes(q) || (cleanNum.length > 0 && tbl.replace(/\D/g, '') === cleanNum);

      // Customer phone: 10-digit number or partial
      const ph = String(ord.customerPhone || '').replace(/\D/g, '');
      const phoneMatch = cleanNum.length > 0 ? ph.includes(cleanNum) : false;

      // Customer name
      const nameMatch = ord.customerName && ord.customerName.toLowerCase().includes(q);

      // Token
      const tk = String((ord as any).orderToken || (ord as any).tokenNumber || '').toLowerCase();
      const tokenMatch = tk.includes(q) || (cleanNum.length > 0 && tk.replace(/\D/g, '') === cleanNum);

      return ordNumMatch || tableMatch || phoneMatch || nameMatch || tokenMatch;
    });
  }, [orders, searchQuery]);

  // Filtered Menu Cards based on horizontal controls and dynamic stock
  const filteredMenuItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter(item => {
      // Hide if marked unavailable in menu catalogue
      const available = item.isAvailableForOrder !== undefined ? item.isAvailableForOrder : item.isAvailable;
      if (available === false) return false;

      const matchesSearch = !q ||
                            item.name.toLowerCase().includes(q) ||
                            (item.description && item.description.toLowerCase().includes(q)) ||
                            (item.category && item.category.toLowerCase().includes(q));
      
      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [menuItems, inventoryItems, selectedCategory, searchQuery]);

  // Add quantity +1 directly with visual toast hint
  const handleAddToCart = (item: MenuItem) => {
    if (!item.isAvailable) {
      onShowToast(`❌ ${item.name} is currently out of stock`);
      return;
    }
    setCart(prev => {
      const existing = prev[item.id];
      if (existing) {
        return {
          ...prev,
          [item.id]: { menuItem: item, quantity: existing.quantity + 1 }
        };
      } else {
        return {
          ...prev,
          [item.id]: { menuItem: item, quantity: 1 }
        };
      }
    });
    onShowToast(`✓ ${item.name} Added`);
  };

  const handleUpdateQty = (itemId: string, delta: number) => {
    setCart(prev => {
      const existing = prev[itemId];
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        const nextCart = { ...prev };
        delete nextCart[itemId];
        return nextCart;
      }
      return {
        ...prev,
        [itemId]: { ...existing, quantity: nextQty }
      };
    });
  };

  const handleClearCart = () => {
    setCart({});
    onShowToast('Cleared current order template');
  };

  // Subtotal & taxes calculation with discount supports
  const cartValues = useMemo(() => {
    const itemsArray = Object.entries(cart)
      .map(([itemId, cartItem]) => {
        const itemObj = cartItem as { menuItem: MenuItem; quantity: number };
        const liveItem = menuItems.find(it => it.id === itemId);
        if (!liveItem) return null;
        return {
          menuItem: liveItem,
          quantity: itemObj.quantity
        };
      })
      .filter((item): item is { menuItem: MenuItem; quantity: number } => item !== null);

    const subtotal = itemsArray.reduce((sum: number, item) => sum + (item.menuItem.price * item.quantity), 0);
    const gstRateVal = taxEnabled ? (taxPercentage / 100) : 0;
    const taxes = Math.round(subtotal * gstRateVal);
    const discountAmount = Math.round(subtotal * (discountPercent / 100));
    const total = Math.max(0, subtotal + taxes - discountAmount);

    return {
      itemsArray,
      subtotal,
      taxes,
      discountAmount,
      total
    };
  }, [cart, menuItems, taxEnabled, taxPercentage, discountPercent]);

  // Dispatch current order ticket
  const handlePlaceOrder = () => {
    if (cartValues.itemsArray.length === 0) {
      onShowToast('Please select dishes to add to the order.');
      return;
    }

    if (selectedType === 'Takeaway' && customerPhone.length > 0) {
      const isPhoneValid = customerPhone.length === 10 && /^[6-9][0-9]{9}$/.test(customerPhone);
      if (!isPhoneValid) {
        if (customerPhone.length < 10) {
          onShowToast('Please enter a valid 10-digit mobile number.');
        } else {
          onShowToast('Mobile number must start with 6, 7, 8, or 9.');
        }
        return;
      }
    }

    if (selectedType === 'Dine-In') {
      if (!selectedTable) {
        onShowToast('Please assign a table.');
        return;
      }
      if (isTableLocked) {
        onShowToast('🔒 Assigned table is locked! Please select/clear another table.');
        return;
      }
    }

    if (selectedType === 'Delivery') {
      if (!deliveryAddress.trim()) {
        onShowToast('Please enter the delivery address.');
        return;
      }
    }

    onAddOrderToKitchen({
      type: selectedType,
      tableNo: selectedType === 'Dine-In' ? selectedTable : undefined,
      items: cartValues.itemsArray,
      customerName: selectedType === 'Dine-In' ? `Dine-In (${selectedTable})` : (customerPhone ? `Guest (${customerPhone.trim()})` : 'Takeaway Guest'),
      customerPhone: customerPhone ? customerPhone.trim() : '',
      deliveryAddress: selectedType === 'Delivery' ? deliveryAddress.trim() : undefined,
      landmark: undefined,
      pickupTime: undefined
    });

    // Reset components input fields
    setCart({});
    setCustomerPhone('');
    setDeliveryAddress('');
    setIsMobileCartOpen(false);
    onShowToast('🎉 Order dispatched successfully!');
  };

  return (
    <PageLayout
      title="Orders"
      subtitle="Manage customer orders, monitor order status and process payments."
      id="orders_view"
      customPadding="p-0"
      pillVariant="green"
    >
      <div className="flex flex-col xl:flex-row gap-4 sm:gap-6 p-3 sm:p-6 pb-24 xl:pb-6 items-start">
        
        {/* LEFT COLUMN: Menu Browsing Area (70% space) */}
        <div className="flex-1 flex flex-col space-y-4">
          
          {/* Top Controls: Compact Horizontal Search Bar & Category Filter Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {/* Search Bar: Compact, horizontal, responsive */}
            <div className="relative w-full sm:w-72 md:w-80 shrink-0">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order #, table, mobile..."
                className="w-full h-8 sm:h-8.5 pl-8.5 pr-7 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs font-bold p-1 cursor-pointer border-none bg-transparent"
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category Filter Pills (Compact horizontal chips) */}
            <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {CATEGORY_CHIPS.map(chip => (
                <button
                  id={`btn_cat_filter_${chip.value}`}
                  key={chip.value}
                  onClick={() => setSelectedCategory(chip.value)}
                  className={`px-3 h-7.5 sm:h-8 rounded-full text-xs font-bold tracking-wide transition-all duration-150 flex items-center gap-1.5 border select-none cursor-pointer shrink-0 ${
                    selectedCategory === chip.value
                      ? 'bg-[#111111] text-white border-[#111111] shadow-xs font-black'
                      : 'bg-white border-gray-200 text-gray-600 hover:text-[#111111] hover:bg-gray-50 hover:border-gray-300'
                  }`}
                >
                  <span className="text-[9px]">{chip.dot}</span>
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Instant Matching Orders Results (when search matches orders) */}
          {searchQuery.trim() && matchingOrders.length > 0 && (
            <div className="bg-white border border-gray-200 rounded-2xl p-3 shadow-2xs space-y-2 animate-fade-in">
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 px-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  Matching Active Orders ({matchingOrders.length})
                </span>
                <span className="text-[10px] text-gray-400 font-medium">Click order to view in Billing</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {matchingOrders.slice(0, 6).map((ord) => (
                  <div
                    key={ord.id}
                    onClick={() => onNavigateToTab?.('Billing')}
                    className="bg-gray-50 hover:bg-emerald-50/50 border border-gray-200 hover:border-[#046c38] rounded-xl p-2.5 transition-all cursor-pointer space-y-1 select-none"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-gray-950 font-mono">
                        {formatOrderNumberDisplay(ord.orderNumber)}
                      </span>
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                        ord.isPaid || ord.status === 'Completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {ord.isPaid ? 'PAID' : (ord.status || 'Active')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-700">
                      <span className="font-bold text-gray-900">{ord.tableNo || ord.type}</span>
                      {ord.customerPhone && (
                        <span className="font-mono text-[10px] text-gray-500 font-medium">
                          {ord.customerPhone}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-gray-400 pt-1 border-t border-gray-200/60">
                      <span className="truncate max-w-[150px] text-gray-600 font-medium">
                        {ord.items?.map(i => `${i.productName || i.menuItem?.name} (x${i.quantity})`).join(', ') || 'Items'}
                      </span>
                      <span className="font-black text-gray-950 font-mono">
                        {currencySymbol}{ord.totalAmount}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Grid of Dishes Menu Cards */}
        {filteredMenuItems.length === 0 ? (
          <div className="bg-white border border-[#EDEDED] rounded-[24px] text-center p-16 shadow-3xs max-w-md mx-auto">
            <Utensils size={36} className="text-gray-300 mx-auto mb-3" />
            <h4 className="text-[15px] font-bold text-gray-800">No active dishes matching your filters</h4>
            <p className="text-[12px] text-gray-400 mt-1">Try adapting your search filters or Category tabs.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {filteredMenuItems.map(dish => {
              const inCartQty = cart[dish.id]?.quantity || 0;
              const badge = getCategoryBadgeDetails(dish.category);
              const stockStatus = isDishStockAvailable(dish, inventoryItems, 'Full', 1);
              const isOutOfStock = !stockStatus.available || dish.isAvailable === false;

              return (
                <div
                  id={`dish_selection_card_${dish.id}`}
                  key={dish.id}
                  onClick={() => { if (inCartQty === 0 && !isOutOfStock) { handleAddToCart(dish); } }}
                  className="group flex flex-col rounded-[16px] border border-[#E2E8F0] bg-white overflow-hidden shadow-sm transition-all duration-300 hover:border-[#111111] hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer select-none h-[230px] flex-shrink-0"
                >
                  {/* Food Image (reduced to 116px height) */}
                  <div className="w-full h-[116px] bg-gray-100 border-b border-[#F1F5F9] relative overflow-hidden flex items-center justify-center flex-shrink-0">
                    <DishCardImage src={dish.imageUrl} name={dish.name} />
                    
                    {/* Subtle dark gradient overlay at bottom of image for text readability */}
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/40 via-black/10 to-transparent pointer-events-none" />

                    {/* Category badge positioned Top Left */}
                    <div className={`absolute top-2 left-2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[8px] font-black shadow-xs bg-white/95 backdrop-blur-xs ${badge.bg}`}>
                      <span>{badge.dot}</span>
                      <span className="tracking-wider">{badge.text}</span>

                    </div>

                    {/* Live item in ticket count top right */}
                    {inCartQty > 0 && (
                      <div className="absolute top-2 right-2 z-10 flex items-center bg-[#111111] text-white border border-white/20 text-[8.5px] font-[800] px-1.5 py-0.5 rounded-full shadow-md">
                        {inCartQty} in cart
                      </div>
                    )}
                  </div>

                  {/* Card Content & Hierarchy */}
                  <div className="p-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-start justify-between gap-1">
                        <h3 className="font-bold text-[12.5px] text-[#111111] group-hover:text-black line-clamp-1 truncate font-sans tracking-tight">
                          {dish.name}
                        </h3>
                      </div>
                      <p className="text-[10px] text-gray-400 leading-[1.25] line-clamp-2 h-[25px]">
                        {dish.description || 'Prepared fresh on-demand with select high-grade kitchen ingredients.'}
                      </p>
                    </div>

                    {/* Price & Quantity Stepper / Add button */}
                    <div className="flex justify-between items-center pt-1.5 border-t border-gray-50 flex-shrink-0">
                      <span className="text-[15px] font-black text-gray-950 tracking-tight font-sans">
                        {currencySymbol}{dish.price}
                      </span>
                      {inCartQty > 0 ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="h-7 inline-flex items-center gap-1.5 bg-gray-950 text-white rounded-full px-2 shadow-xs border border-gray-900"
                        >
                          <button
                            type="button"
                            id={`btn_qty_minus_${dish.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateQty(dish.id, -1);
                            }}
                            className="w-5 h-5 flex items-center justify-center text-white/90 hover:text-white rounded-full hover:bg-white/20 active:scale-90 transition-all cursor-pointer"
                            title="Decrease quantity"
                          >
                            <Minus size={11} className="stroke-[3]" />
                          </button>
                          <span className="min-w-[14px] text-center font-black text-xs text-white select-none">
                            {inCartQty}
                          </span>
                          <button
                            type="button"
                            id={`btn_qty_plus_${dish.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateQty(dish.id, 1);
                            }}
                            className="w-5 h-5 flex items-center justify-center text-white/90 hover:text-white rounded-full hover:bg-white/20 active:scale-90 transition-all cursor-pointer"
                            title="Increase quantity"
                          >
                            <Plus size={11} className="stroke-[3]" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          id={`btn_add_dish_${dish.id}`}
                          disabled={isOutOfStock}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isOutOfStock) handleAddToCart(dish);
                          }}
                          className={`h-7 px-3 rounded-full text-[11px] font-bold tracking-wider flex items-center gap-1 shadow-xs transition-all border-none ${
                            isOutOfStock 
                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                              : 'bg-gray-950 hover:bg-black text-white active:scale-95 cursor-pointer'
                          }`}
                        >
                          <span>{isOutOfStock ? 'OUT' : 'ADD'}</span>
                          {!isOutOfStock && <Plus size={10} className="stroke-[3]" />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT COLUMN (DESKTOP) & FULL SCREEN CART DRAWER (MOBILE) */}
      <div className={`
        ${isMobileCartOpen 
          ? 'fixed inset-0 z-50 flex flex-col bg-white overflow-hidden pt-[env(safe-area-inset-top,0px)]' 
          : 'hidden xl:flex w-full xl:w-[360px] bg-white border border-gray-200 xl:rounded-[24px] shadow-sm p-4 sm:p-5 h-fit flex-col space-y-3.5 xl:sticky xl:top-4'
        }
      `}>
        {/* Top Header Box (Full solid black box) */}
        <div className={isMobileCartOpen ? 'p-3.5 pb-0 shrink-0 bg-white' : ''}>
          <div className="w-full bg-black text-white rounded-2xl px-4 py-3 flex items-center justify-between shadow-sm select-none">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(false)}
                className="xl:hidden flex items-center justify-center w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white transition-all border-none cursor-pointer"
                title="Back to Order"
              >
                <ArrowLeft size={16} className="stroke-[2.5] text-white" />
              </button>
              <h2 className="text-sm font-black text-white uppercase tracking-wider">CURRENT ORDER</h2>
            </div>
            {cartValues.itemsArray.length > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                className="text-xs font-bold text-red-500 hover:text-red-400 flex items-center gap-1.5 transition-colors cursor-pointer bg-transparent border-none py-1 px-2 rounded-lg hover:bg-red-500/10"
              >
                <Trash2 size={13} className="text-red-500" />
                <span className="text-red-500 font-bold">Reset Cart</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div className={isMobileCartOpen ? 'flex-1 overflow-y-auto p-3.5 pt-3 space-y-3' : 'space-y-3'}>
          {/* Service Selector: Dine In vs Takeaway (Delivery removed) */}
          <div className="bg-gray-100 p-1 rounded-xl grid grid-cols-2 text-center select-none">
            {(['Dine-In', 'Takeaway'] as const).map(type => (
              <button
                id={`tab_srv_${type}`}
                key={type}
                onClick={() => setSelectedType(type)}
                className={`py-2 rounded-lg text-xs font-bold tracking-wide uppercase transition-all cursor-pointer ${
                  selectedType === type
                    ? 'bg-white text-gray-950 shadow-xs font-black'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {type === 'Dine-In' ? 'Dine In' : type}
              </button>
            ))}
          </div>

          {/* Customer Details & Table Selections */}
          <div className="space-y-3 bg-gray-50/80 rounded-2xl p-3.5 border border-gray-100">
            {/* Customer Mobile Number (Hidden for Dine-In per Requirement 3; shown for Takeaway) */}
            {selectedType !== 'Dine-In' && (
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold text-gray-700 uppercase tracking-wider block">Customer Mobile Number (Optional)</label>
                <input
                  type="tel"
                  placeholder="Enter 10-Digit Mobile Number"
                  value={customerPhone}
                  onChange={(e) => {
                    const numericVal = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
                    setCustomerPhone(numericVal);
                  }}
                  className="w-full h-11 px-3.5 bg-white border border-gray-200 rounded-xl text-sm font-medium font-sans text-gray-700 placeholder:text-gray-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-gray-950/10 focus:border-gray-950 transition-all"
                  maxLength={10}
                />
                {customerPhone.length > 0 && (
                  <p className={`text-[10px] font-semibold ${customerPhone.length === 10 && /^[6-9]/.test(customerPhone) ? 'text-emerald-600' : 'text-rose-500'}`}>
                    {customerPhone.length < 10 
                      ? "Enter 10-digit mobile number" 
                      : (!/^[6-9]/.test(customerPhone) 
                        ? "Must start with 6, 7, 8, or 9" 
                        : "✓ Valid Mobile Number")}
                  </p>
                )}
              </div>
            )}

            {/* Conditional Table Selector */}
            {selectedType === 'Dine-In' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-extrabold text-gray-700 uppercase tracking-wider block">Select Table</label>
                  {tableStatuses[selectedTable] === 'Occupied' ? (
                    <span className="text-[9px] font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full uppercase tracking-wider border border-rose-200">
                      Occupied
                    </span>
                  ) : (
                    <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full uppercase tracking-wider border border-emerald-200">
                      Available
                    </span>
                  )}
                </div>
                <select
                  id="select_dest_table"
                  value={selectedTable}
                  onChange={(e) => setSelectedTable(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-950/10 focus:border-gray-950 transition-all cursor-pointer"
                >
                  {dynamicTables.map(t => {
                    const isOccupied = tableStatuses[t] === 'Occupied';
                    return (
                      <option 
                        key={t} 
                        value={t} 
                        disabled={isOccupied} 
                        className={isOccupied ? "text-gray-400 bg-gray-100" : "text-gray-900"}
                      >
                        {t}{isOccupied ? ' (Occupied)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* Cart Items list */}
          <div className={`space-y-2 ${isMobileCartOpen ? '' : 'max-h-[260px] overflow-y-auto pr-0.5'}`}>
            {cartValues.itemsArray.length === 0 ? (
              <div className="py-8 text-center text-gray-400 space-y-2 select-none">
                <Utensils size={28} className="mx-auto text-gray-300 stroke-[1.5]" />
                <p className="text-xs font-bold uppercase tracking-wider text-gray-400">No Items Added</p>
                <p className="text-[11px] text-gray-400">Select dishes from the menu to start order.</p>
              </div>
            ) : (
              cartValues.itemsArray.map(item => (
                <div 
                  key={item.menuItem.id} 
                  className="flex items-center justify-between gap-3 p-2.5 border border-gray-100 rounded-xl bg-gray-50/60 hover:bg-gray-50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-xs text-gray-900 truncate block">{item.menuItem.name}</span>
                    <span className="text-[11px] text-gray-500 font-semibold">
                      {currencySymbol}{item.menuItem.price} each
                    </span>
                  </div>
                  
                  {/* Stepper with [ - qty + ] */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center border border-gray-200 rounded-lg bg-white p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.menuItem.id, -1)}
                        className="w-6 h-6 flex items-center justify-center text-gray-500 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors cursor-pointer border-none"
                      >
                        <Minus size={11} className="stroke-[3]" />
                      </button>
                      <span className="w-5 text-center font-black text-xs text-gray-800">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.menuItem.id, 1)}
                        className="w-6 h-6 flex items-center justify-center text-gray-500 hover:text-black rounded hover:bg-gray-100 transition-colors cursor-pointer border-none"
                      >
                        <Plus size={11} className="stroke-[3]" />
                      </button>
                    </div>

                    {/* Quick Trash remove */}
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(item.menuItem.id, -item.quantity)}
                      className="p-1.5 text-gray-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-all cursor-pointer border-none bg-transparent"
                      title="Remove item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Dynamic Billing Breakdowns */}
          <div className="border-t border-gray-100 pt-3 space-y-2 select-none text-xs text-gray-500 font-medium font-sans">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-bold text-gray-800">{currencySymbol}{cartValues.subtotal}</span>
            </div>
            
            {taxEnabled && (
              <div className="flex justify-between">
                <span>Tax ({taxPercentage}%)</span>
                <span className="font-bold text-gray-800">{currencySymbol}{cartValues.taxes}</span>
              </div>
            )}

            {/* Total Block */}
            <div className="border-t border-gray-100 pt-2.5 flex justify-between items-baseline">
              <span className="font-extrabold text-gray-900 text-xs uppercase tracking-wider">Grand Total</span>
              <span id="label_cart_total_price" className="text-2xl font-black text-gray-950 tracking-tight">
                {currencySymbol}{cartValues.total}
              </span>
            </div>
          </div>

          {/* On Desktop: ORDER Dispatcher Button */}
          <div className="hidden xl:block pt-1">
            <button
              id="btn_send_kitchen_ticket_desktop"
              onClick={handlePlaceOrder}
              disabled={
                cartValues.itemsArray.length === 0 || 
                (selectedType === 'Dine-In' && (isTableLocked || !selectedTable)) ||
                (selectedType === 'Takeaway' && customerPhone.length > 0 && (customerPhone.length < 10 || !/^[6-9]/.test(customerPhone)))
              }
              className="w-full h-12 rounded-xl font-bold text-sm bg-black hover:bg-neutral-800 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed text-white uppercase tracking-wider text-center transition-all duration-150 flex items-center justify-center gap-2 active:scale-[0.99] shadow-sm hover:shadow-md cursor-pointer border-none"
            >
              {isTableLocked && selectedType === 'Dine-In' ? (
                <span className="flex items-center gap-1.5">
                  <Lock size={15} /> 
                  TABLE OCCUPIED
                </span>
              ) : (
                <span>ORDER</span>
              )}
            </button>
          </div>
        </div>

        {/* ON MOBILE: Docked bottom action bar with ORDER button (ZERO dead space at bottom) */}
        {isMobileCartOpen && (
          <div className="xl:hidden shrink-0 bg-white border-t border-gray-200/90 p-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
            <button
              id="btn_send_kitchen_ticket"
              onClick={handlePlaceOrder}
              disabled={
                cartValues.itemsArray.length === 0 || 
                (selectedType === 'Dine-In' && (isTableLocked || !selectedTable)) ||
                (selectedType === 'Takeaway' && customerPhone.length > 0 && (customerPhone.length < 10 || !/^[6-9]/.test(customerPhone)))
              }
              className="w-full h-12 rounded-xl font-bold text-sm bg-black hover:bg-neutral-800 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed text-white uppercase tracking-wider text-center transition-all duration-150 flex items-center justify-center gap-2 active:scale-[0.99] shadow-sm cursor-pointer border-none"
            >
              {isTableLocked && selectedType === 'Dine-In' ? (
                <span className="flex items-center gap-1.5">
                  <Lock size={15} /> 
                  TABLE OCCUPIED
                </span>
              ) : (
                <span>ORDER</span>
              )}
            </button>
          </div>
        )}

      </div>

      {/* Floating Sticky Cart Summary on Mobile (above bottom nav bar) */}
      {cartValues.itemsArray.length > 0 && !isMobileCartOpen && (
        <div className="xl:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] inset-x-0 h-16 bg-black border-t border-neutral-900 text-white px-5 flex items-center justify-between z-35 shadow-lg select-none">
          <div className="flex flex-col text-left">

            <span className="text-sm font-black text-white leading-none">
              {cartValues.itemsArray.reduce((acc, i) => acc + i.quantity, 0)} Items • {currencySymbol}{cartValues.total}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileCartOpen(true)}
            className="h-10 px-4 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl text-xs font-black uppercase tracking-wider transition-colors border-none cursor-pointer shadow-sm flex items-center gap-1"
          >
            <span>View Cart</span>
            <ArrowRight size={12} className="stroke-[2.5]" />
          </button>
        </div>
      )}

    </div>
  </PageLayout>
);
}
