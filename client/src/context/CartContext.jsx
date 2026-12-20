import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getFallbackProductImage } from '../utils/formatters';

const CartContext = createContext(null);
const CART_STORAGE_KEY = 'farmdirect_cart_v1';

const roundMoney = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

export function getApplicableBulkDiscount(bulkDiscounts, quantity) {
  if (!Array.isArray(bulkDiscounts) || bulkDiscounts.length === 0) return 0;
  const eligible = bulkDiscounts
    .filter((tier) => quantity >= tier.minQty)
    .sort((a, b) => b.discountPercent - a.discountPercent);
  return eligible[0]?.discountPercent || 0;
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const addItem = useCallback((product, requestedQty) => {
    const minOrder = product.minOrderQty || 1;
    const maxStock = product.availableStock || 0;
    if (maxStock <= 0) return { ok: false, reason: 'Product is out of stock.' };

    const addQty = Math.max(minOrder, Number(requestedQty) || minOrder);

    let clamped = false;
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === product._id);
      if (idx > -1) {
        const current = prev[idx];
        const nextQty = Math.min(maxStock, current.quantity + addQty);
        if (nextQty < current.quantity + addQty) clamped = true;
        const next = [...prev];
        next[idx] = {
          ...current,
          pricePerUnit: product.pricePerUnit,
          availableStock: maxStock,
          bulkDiscounts: product.bulkDiscounts || [],
          listingType: product.listingType || 'ready',
          expectedHarvestDate: product.expectedHarvestDate || null,
          reservationDepositPercent: product.reservationDepositPercent || 25,
          harvestStatus: product.harvestStatus || 'scheduled',
          originalPrice: product.originalPrice || null,
          rescueDiscountPercent: product.rescueDiscountPercent || 0,
          rescueExpiresAt: product.rescueExpiresAt || null,
          rescueReason: product.rescueReason || '',
          quantity: nextQty,
        };
        return next;
      }

      const initialQty = Math.min(maxStock, addQty);
      const farmerUserId =
        typeof product.farmerId === 'object' ? product.farmerId._id : product.farmerId;
      const farmName =
        product.farmerProfileId?.farmName ||
        product.farmerId?.name ||
        'Local Farm';

      return [
        ...prev,
        {
          productId: product._id,
          name: product.name,
          category: product.category,
          pricePerUnit: product.pricePerUnit,
          unit: product.unit,
          availableStock: maxStock,
          minOrderQty: minOrder,
          image: product.images?.[0] || getFallbackProductImage(product.category),
          farmerId: farmerUserId,
          farmName,
          bulkDiscounts: product.bulkDiscounts || [],
          listingType: product.listingType || 'ready',
          expectedHarvestDate: product.expectedHarvestDate || null,
          reservationDepositPercent: product.reservationDepositPercent || 25,
          harvestStatus: product.harvestStatus || 'scheduled',
          originalPrice: product.originalPrice || null,
          rescueDiscountPercent: product.rescueDiscountPercent || 0,
          rescueExpiresAt: product.rescueExpiresAt || null,
          rescueReason: product.rescueReason || '',
          quantity: initialQty,
        },
      ];
    });

    return { ok: true, clamped };
  }, []);

  const updateQuantity = useCallback((productId, nextQty) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const minQ = item.minOrderQty || 1;
        const maxQ = item.availableStock || minQ;
        const clampedQty = Math.max(minQ, Math.min(maxQ, Number(nextQty) || minQ));
        return { ...item, quantity: clampedQty };
      })
    );
  }, []);

  const removeItem = useCallback((productId) => {
    setItems((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const mergeValidatedItems = useCallback((validatedItems = []) => {
    if (!Array.isArray(validatedItems) || validatedItems.length === 0) return;
    setItems((prev) => {
      const next = [...prev];
      for (const incoming of validatedItems) {
        const idx = next.findIndex((i) => i.productId === incoming.productId);
        const maxStock = incoming.availableStock || incoming.quantity || 1;
        const minQ = incoming.minOrderQty || 1;
        if (idx > -1) {
          const combined = Math.min(
            maxStock,
            Math.max(minQ, next[idx].quantity + incoming.quantity)
          );
          next[idx] = {
            ...next[idx],
            ...incoming,
            image: incoming.image || getFallbackProductImage(incoming.category),
            quantity: combined,
          };
        } else {
          next.push({
            ...incoming,
            image: incoming.image || getFallbackProductImage(incoming.category),
          });
        }
      }
      return next;
    });
  }, []);

  const summary = useMemo(() => {
    const farmGroupsMap = new Map();

    for (const item of items) {
      const fKey = item.farmerId || 'unknown';
      if (!farmGroupsMap.has(fKey)) {
        farmGroupsMap.set(fKey, {
          farmerId: fKey,
          farmName: item.farmName || 'Local Farm',
          items: [],
          itemsTotal: 0,
          discountTotal: 0,
          netItemsTotal: 0,
          deliveryFee: 0,
          grandTotal: 0,
        });
      }
      const discountPercent = getApplicableBulkDiscount(
        item.bulkDiscounts,
        item.quantity
      );
      const lineGross = roundMoney(item.pricePerUnit * item.quantity);
      const lineDiscount = roundMoney(lineGross * (discountPercent / 100));
      const lineSubtotal = roundMoney(lineGross - lineDiscount);

      const group = farmGroupsMap.get(fKey);
      group.items.push({
        ...item,
        discountPercent,
        lineGross,
        lineDiscount,
        lineSubtotal,
      });
      group.itemsTotal = roundMoney(group.itemsTotal + lineGross);
      group.discountTotal = roundMoney(group.discountTotal + lineDiscount);
      group.netItemsTotal = roundMoney(group.itemsTotal - group.discountTotal);
    }

    const farmGroups = [...farmGroupsMap.values()].map((g) => {
      const deliveryFee = g.netItemsTotal >= 500 ? 0 : 40;
      return {
        ...g,
        deliveryFee,
        grandTotal: roundMoney(g.netItemsTotal + deliveryFee),
      };
    });

    const itemsTotal = roundMoney(
      farmGroups.reduce((s, g) => s + g.itemsTotal, 0)
    );
    const discountTotal = roundMoney(
      farmGroups.reduce((s, g) => s + g.discountTotal, 0)
    );
    const deliveryFeeTotal = roundMoney(
      farmGroups.reduce((s, g) => s + g.deliveryFee, 0)
    );
    const grandTotal = roundMoney(
      farmGroups.reduce((s, g) => s + g.grandTotal, 0)
    );

    const preHarvestItems = items.filter((i) => i.listingType === 'pre_harvest');
    const hasPreHarvest = preHarvestItems.length > 0;
    const hasFlashRescue = items.some((i) => i.listingType === 'flash_rescue');
    const depositDueNowEstimate = roundMoney(
      farmGroups.reduce(
        (sum, g) =>
          sum +
          g.items.reduce((itemSum, i) => {
            if (i.listingType === 'pre_harvest') {
              const pct = Number(i.reservationDepositPercent || 25);
              return itemSum + roundMoney(i.lineSubtotal * (pct / 100));
            }
            return itemSum + i.lineSubtotal;
          }, 0),
        0
      )
    );

    return {
      itemCount: items.length,
      totalQuantity: items.reduce((s, i) => s + i.quantity, 0),
      farmGroups,
      itemsTotal,
      discountTotal,
      deliveryFeeTotal,
      grandTotal,
      hasPreHarvest,
      hasFlashRescue,
      depositDueNowEstimate,
    };
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        ...summary,
        addItem,
        mergeValidatedItems,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within a CartProvider');
  return ctx;
};
