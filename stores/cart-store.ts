import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { ICartItem } from '@/app/models/cart';

interface ICartStoreState {
  resetCart: () => void;
  cartItems: ICartItem[];
  addToCart: (product: ICartItem) => void;
  removeFromCart: (productId: string | number) => void;
  updateQuantity: (productId: string | number, quantity: number) => void;
}

export const useCartStore = create(
  persist<ICartStoreState>(
    (set) => ({
      cartItems: [],
      addToCart: (product: ICartItem) =>
        set((state) => {
          const existingProduct = state.cartItems.find(
            (item) => item.id === product.item?._id,
          );
          if (existingProduct) {
            return {
              cartItems: state.cartItems.map((item) =>
                item.id === product.item?._id
                  ? { ...item, quantity: item.quantity + product.quantity }
                  : item,
              ),
            };
          } else {
            return {
              cartItems: [...state.cartItems, product],
            };
          }
        }),
      removeFromCart: (productId: string | number) =>
        set((state) => ({
          cartItems: state.cartItems.filter(
            (product) => product.id !== productId,
          ),
        })),
      updateQuantity: (productId: string | number, quantity: number) =>
        set((state) => ({
          cartItems: state.cartItems.map((item) =>
            item.id === productId ? { ...item, quantity } : item,
          ),
        })),
      resetCart: () =>
        set(() => ({
          cartItems: [],
        })),
    }),
    {
      name: 'cart-storage', // ME-007: Name of the item in the storage (must be unique)
    },
  ),
);
