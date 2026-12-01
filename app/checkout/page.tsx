'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';

import { FormEvent, useState } from 'react';
import { CiCircleRemove } from 'react-icons/ci';
import { useQuery } from '@tanstack/react-query';
import { MinusIcon, MoveRight, PlusIcon, ShoppingBag } from 'lucide-react';

import { ProductCard } from '@/components/cards/product-card';
import CustomBreadcrumb from '@/components/custom-breadcrumb';
import { ProductCardSkeleton } from '@/components/skeleton/product-card-skeleton';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth/useAuth';
import { calculateOrderSummary } from '@/lib/order-utils';
import { useCartStore } from '@/stores/cart-store';
import { axios, getProducts } from '@/utils';

import { IProduct } from '../models/products';
import { LINK } from '../navigation/router';

export default function Checkout() {
  const navigate = useRouter();

  const [limit] = useState(4);
  const [offset] = useState(0);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);

  const { cartItems, removeFromCart, updateQuantity } = useCartStore();
  const { user } = useAuth();

  const {
    data,
    isLoading,
    isError: isProductsError,
  } = useQuery({
    queryKey: ['products', limit, offset],
    queryFn: () => {
      const params = new URLSearchParams();

      params.append('limit', limit.toString());
      params.append('offset', offset.toString());

      return getProducts({
        api: axios,
        url: params as unknown as string,
      });
    },
    select: (data) => data.data.products,
  });

  const summary = calculateOrderSummary(
    cartItems.map((ci) => ({
      unitPrice: ci.item?.price?.totalAmount?.value ?? 0,
      quantity: ci.quantity,
    })),
    appliedPromo,
  );

  const handleIncrease = (
    productId: string | number,
    currentQuantity: number,
  ) => {
    updateQuantity(productId, currentQuantity + 1);
  };

  const handleDecrease = (
    productId: string | number,
    currentQuantity: number,
  ) => {
    if (currentQuantity > 1) {
      updateQuantity(productId, currentQuantity - 1);
    }
  };

  const handleNavigateToProduct = (product: IProduct) => {
    navigate.push(`/${LINK.PRODUCT}/${product._id}`);
  };

  const handleApplyPromo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = promoInput.trim().toUpperCase();

    if (!code) {
      setAppliedPromo('');
      setPromoFeedback(null);

      return;
    }

    const preview = calculateOrderSummary(
      [{ unitPrice: 100, quantity: 1 }],
      code,
    );

    if (preview.discount > 0) {
      setAppliedPromo(code);
      setPromoFeedback(`Promo code ${code} applied (10% off items).`);
    } else {
      setAppliedPromo('');
      setPromoFeedback('Invalid promo code. Try SAVE10 or WELCOME10.');
    }
  };

  const handleProceedToCheckout = () => {
    if (cartItems.length === 0) return;

    const target = summary.appliedPromoCode
      ? `/${LINK.CHECKOUT}/${LINK.BILLING_DETAILS}?promo=${encodeURIComponent(
          summary.appliedPromoCode,
        )}`
      : `/${LINK.CHECKOUT}/${LINK.BILLING_DETAILS}`;

    if (!user) {
      navigate.push(`/${LINK.LOGIN}?redirect=${encodeURIComponent(target)}`);

      return;
    }

    navigate.push(target);
  };

  return (
    <section className="bg-white py-8 antialiased dark:bg-gray-900 md:py-16">
      <div className="mx-auto max-w-screen-2xl px-6 pt-8">
        <CustomBreadcrumb />
        <h2 className="text-4xl font-bold font-playfair text-gray-900 dark:text-white mt-6">
          Shopping Cart
        </h2>

        {cartItems.length === 0 ? (
          <div className="mt-8 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 p-12 text-center space-y-4">
            <ShoppingBag className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="text-2xl font-playfair font-semibold">
              Your cart is empty
            </h3>
            <p className="text-sm text-muted-foreground font-noto">
              Browse products and add items to your cart to begin checkout.
            </p>
            <Button
              onClick={() => navigate.push(`/${LINK.PRODUCT}`)}
              className="font-poppins text-white"
            >
              Browse Products
            </Button>
          </div>
        ) : (
          <div className="mt-6 sm:mt-8 md:gap-6 lg:flex lg:items-start xl:gap-8">
            <div className="mx-auto w-full flex-none lg:max-w-2xl xl:max-w-4xl">
              <div className="space-y-6">
                {cartItems.map((product) => {
                  const unitPrice =
                    product?.item?.price?.totalAmount?.value ?? 0;

                  const lineTotal = unitPrice * product.quantity;

                  return (
                    <Card
                      key={product?.item?._id}
                      className="relative rounded-lg shadow-sm dark:border-gray-700 dark:bg-gray-800 flex flex-col sm:flex-row"
                    >
                      <Button
                        variant="ghost"
                        aria-label={`Remove ${product?.item?.name}`}
                        className="absolute top-4 right-4"
                        onClick={() => {
                          removeFromCart(product?.item?._id);
                        }}
                      >
                        <CiCircleRemove className="dark:text-white text-red-600 text-lg" />
                      </Button>
                      <CardHeader>
                        <Image
                          className="h-32 w-44 object-cover rounded-lg"
                          src={
                            product?.item?.image?.absUrl ||
                            'https://img.freepik.com/premium-vector/vector-illustration-about-concept-no-items-found-no-results-found_675567-6604.jpg?w=826'
                          }
                          alt={product?.item.name || 'Product Image'}
                          width={300}
                          height={300}
                        />
                      </CardHeader>
                      <CardContent className="mt-2 sm:mt-5 flex-1">
                        <CardTitle className="text-2xl font-medium text-gray-900 dark:text-white font-playfair pb-2 pr-8">
                          {product?.item?.name}
                        </CardTitle>
                        <CardDescription className="text-base text-gray-500 dark:text-gray-400 font-noto pb-1">
                          Category:{' '}
                          {product?.item?.categories
                            ?.map((category) => category.name)
                            .join(', ') || 'N/A'}
                        </CardDescription>
                        <CardDescription className="text-base text-gray-500 dark:text-gray-400 font-noto pb-2">
                          Color: {product?.item?.specifications?.color ?? 'N/A'}
                        </CardDescription>
                        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                          <div className="flex items-center">
                            <Button
                              variant="ghost"
                              aria-label="Decrease quantity"
                              onClick={() =>
                                handleDecrease(
                                  product?.item?._id,
                                  product.quantity,
                                )
                              }
                            >
                              <MinusIcon className="h-3 w-3 text-gray-900 dark:text-white" />
                            </Button>
                            <h4 className="text-base font-semibold font-noto text-gray-900 dark:text-white mx-4">
                              {product.quantity}
                            </h4>
                            <Button
                              variant="ghost"
                              aria-label="Increase quantity"
                              onClick={() =>
                                handleIncrease(
                                  product?.item?._id,
                                  product.quantity,
                                )
                              }
                            >
                              <PlusIcon className="h-3 w-3 text-gray-900 dark:text-white" />
                            </Button>
                          </div>
                          <div className="text-right font-noto">
                            <p className="text-xs text-muted-foreground">
                              ${unitPrice.toFixed(2)} each
                            </p>
                            <p className="text-lg font-bold text-primary">
                              ${lineTotal.toFixed(2)}
                            </p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>

            <div className="mx-auto mt-6 max-w-4xl flex-1 space-y-6 lg:mt-0 lg:w-full">
              <div className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
                <p className="text-3xl font-semibold text-gray-900 dark:text-white font-playfair">
                  Order summary
                </p>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <dl className="flex items-center justify-between gap-4">
                      <dt className="text-base font-normal font-noto text-gray-500 dark:text-gray-400">
                        Items Subtotal
                      </dt>
                      <dd className="text-base font-medium font-noto text-gray-900 dark:text-white">
                        ${summary.itemsTotal.toFixed(2)}
                      </dd>
                    </dl>

                    <dl className="flex items-center justify-between gap-4">
                      <dt className="text-base font-normal font-noto text-gray-500 dark:text-gray-400">
                        Delivery Charges
                      </dt>
                      <dd className="text-base font-medium font-noto text-gray-900 dark:text-white">
                        {summary.shippingFee === 0
                          ? 'Free'
                          : `$${summary.shippingFee.toFixed(2)}`}
                      </dd>
                    </dl>

                    <dl className="flex items-center justify-between gap-4">
                      <dt className="text-base font-normal font-noto text-gray-500 dark:text-gray-400">
                        Estimated Tax (8%)
                      </dt>
                      <dd className="text-base font-medium font-noto text-gray-900 dark:text-white">
                        ${summary.tax.toFixed(2)}
                      </dd>
                    </dl>

                    {summary.discount > 0 && (
                      <dl className="flex items-center justify-between gap-4 text-primary">
                        <dt className="text-base font-normal font-noto">
                          Discount ({summary.appliedPromoCode})
                        </dt>
                        <dd className="text-base font-medium font-noto">
                          -${summary.discount.toFixed(2)}
                        </dd>
                      </dl>
                    )}
                  </div>

                  <dl className="flex items-center justify-between gap-4 border-t border-gray-200 pt-2 dark:border-gray-700">
                    <dt className="text-base font-bold font-noto text-gray-900 dark:text-white">
                      Total Price
                    </dt>
                    <dd className="text-base font-bold font-noto text-gray-900 dark:text-white">
                      ${summary.orderTotal.toFixed(2)}
                    </dd>
                  </dl>
                </div>

                {!user && (
                  <p className="text-xs text-muted-foreground font-noto">
                    You will be asked to sign in with Google or email and
                    password before placing your order.
                  </p>
                )}

                <div className="flex items-center justify-between gap-4 pt-4">
                  <Button
                    variant="ghost"
                    className="w-full font-poppins font-medium text-sm"
                    onClick={() => navigate.push(LINK.HOME)}
                  >
                    Continue Shopping
                    <MoveRight className="h-4 w-4 ml-1" />
                  </Button>

                  <Button
                    variant="default"
                    className="w-full font-poppins font-medium text-sm text-white"
                    onClick={handleProceedToCheckout}
                  >
                    Proceed to Checkout
                  </Button>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
                <form onSubmit={handleApplyPromo} className="flex gap-4">
                  <Input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="block w-full font-noto rounded-lg border border-gray-300 bg-gray-50 p-2.5 text-sm text-gray-900"
                    placeholder="Apply coupon code (e.g. SAVE10)"
                  />
                  <Button
                    type="submit"
                    variant="default"
                    className="w-36 font-poppins text-sm font-medium text-white"
                  >
                    Apply
                  </Button>
                </form>
                {promoFeedback && (
                  <p
                    className={`text-xs font-noto ${
                      summary.discount > 0 ? 'text-primary' : 'text-red-600'
                    }`}
                  >
                    {promoFeedback}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="hidden xl:mt-16 xl:block">
          <h3 className="text-4xl font-bold font-playfair text-gray-900 dark:text-white">
            May you also like
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-8 mt-6">
            {isLoading
              ? Array.from({ length: 4 }).map((_, index) => (
                  <ProductCardSkeleton key={index} />
                ))
              : !isProductsError &&
                data &&
                data.map((product: IProduct, index: number) => (
                  <ProductCard
                    key={product._id ?? index}
                    data={product}
                    handleNavigateToProduct={() =>
                      handleNavigateToProduct(product)
                    }
                  />
                ))}
          </div>
        </div>
      </div>
    </section>
  );
}
