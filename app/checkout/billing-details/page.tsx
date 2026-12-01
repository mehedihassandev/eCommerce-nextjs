'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { Suspense, useEffect, useState } from 'react';
import { Control, Resolver, SubmitHandler, useForm } from 'react-hook-form';
import { MdDiscount } from 'react-icons/md';
import { yupResolver } from '@hookform/resolvers/yup';
import { useQueryClient } from '@tanstack/react-query';
import { Calendar, Lock, ShoppingBag } from 'lucide-react';
import * as Yup from 'yup';

import {
  formFields,
  formValues,
  paymentMethods,
} from '@/app/constants/billing-details';
import { FORM_INPUT_TYPE } from '@/app/constants/from-input-type';
import { IBillingDetailsFormData } from '@/app/models/billing-details';
import { LINK } from '@/app/navigation/router';
import { GoogleSignInButton } from '@/components/auth/google-signin-button';
import { ContentWrapper } from '@/components/content-wrapper/content-wrapper';
import CustomBreadcrumb from '@/components/custom-breadcrumb';
import { Loader } from '@/components/loaders/loader';
import { RhfTextField } from '@/components/rhf-textfield/rhf-textfield';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth/useAuth';
import { calculateOrderSummary, getDeliveryWindow } from '@/lib/order-utils';
import { cn } from '@/lib/utils';
import { useCartStore } from '@/stores/cart-store';

export interface IFormFieldProps {
  field: {
    name: keyof IBillingDetailsFormData;
    inputType: string;
    options?: { label: string; value: string }[];
    placeholder?: string;
  };
  control: Control<IBillingDetailsFormData>;
}

const formatDisplayDate = (date: Date): string =>
  date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

const BillingDetailsContent = () => {
  const navigate = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const initialPromo = searchParams.get('promo') ?? '';

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const { user, isLoading: isAuthLoading } = useAuth();
  const { cartItems, resetCart } = useCartStore();

  const schema = Yup.object().shape({
    first_name: Yup.string().required('First Name is required'),
    last_name: Yup.string().required('Last Name is required'),
    address: Yup.string().required('Address is required'),
    state: Yup.string().required('City / State is required'),
    zip: Yup.string().required('Zip is required'),
    email: Yup.string().email('Invalid email').required('Email is required'),
    phone: Yup.string().required('Phone is required'),
    country: Yup.string().required('Country is required'),
    promo_code: Yup.string(),
  });

  const { control, handleSubmit, reset, watch } =
    useForm<IBillingDetailsFormData>({
      resolver: yupResolver(
        schema,
      ) as unknown as Resolver<IBillingDetailsFormData>,
      defaultValues: {
        ...formValues,
        promo_code: initialPromo,
      },
    });

  const promoCodeValue = watch('promo_code');

  useEffect(() => {
    if (!user) return;

    const nameParts = (user.name || '').trim().split(/\s+/);
    const defaultFirst = user.shippingAddress.firstName || nameParts[0] || '';

    const defaultLast =
      user.shippingAddress.lastName || nameParts.slice(1).join(' ') || '';

    reset({
      first_name: defaultFirst,
      last_name: defaultLast,
      address: user.shippingAddress.address || '',
      state: user.shippingAddress.state || '',
      zip: user.shippingAddress.zip || '',
      email: user.email || '',
      phone: user.phone || '',
      country: user.shippingAddress.country || '',
      promo_code: initialPromo,
    });
  }, [user, reset, initialPromo]);

  const summary = calculateOrderSummary(
    cartItems.map((ci) => ({
      unitPrice: ci.item?.price?.totalAmount?.value ?? 0,
      quantity: ci.quantity,
    })),
    promoCodeValue,
  );

  const deliveryPreview = getDeliveryWindow(new Date());

  const FormField = ({ field, control: formControl }: IFormFieldProps) => {
    const { name, inputType, options, placeholder } = field;

    const FormInputField =
      FORM_INPUT_TYPE[inputType as keyof typeof FORM_INPUT_TYPE];

    return (
      <div className="w-full">
        <FormInputField
          control={formControl}
          name={name as keyof IBillingDetailsFormData}
          options={options || []}
          placeholder={placeholder}
        />
      </div>
    );
  };

  const renderFields = (fieldNames: string[]) => {
    return formFields
      .filter((field) => fieldNames.includes(field.name))
      .map((field, index) => (
        <FormField key={index} field={field} control={control} />
      ));
  };

  const onSubmit: SubmitHandler<IBillingDetailsFormData> = async (data) => {
    setSubmitError(null);

    if (!selectedMethod) {
      setSubmitError(
        'Please select a payment method before placing your order.',
      );

      return;
    }

    if (cartItems.length === 0) {
      setSubmitError('Your cart is empty.');

      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          items: cartItems.map((item) => ({
            productId: String(item.item._id),
            quantity: item.quantity,
          })),
          shippingAddress: {
            firstName: data.first_name,
            lastName: data.last_name,
            email: data.email,
            phone: data.phone,
            address: data.address,
            state: data.state,
            zip: data.zip,
            country: data.country,
          },
          paymentMethod: selectedMethod,
          promoCode: data.promo_code,
        }),
      });

      const result = (await res.json().catch(() => ({}))) as {
        order?: { _id: string };
        error?: string;
      };

      if (res.status === 401) {
        navigate.push(
          `/${LINK.LOGIN}?redirect=${encodeURIComponent(
            `/${LINK.CHECKOUT}/${LINK.BILLING_DETAILS}`,
          )}`,
        );

        return;
      }

      if (!res.ok || !result.order) {
        setSubmitError(
          result.error ?? 'Unable to place your order. Please try again.',
        );

        return;
      }

      resetCart();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
        queryClient.invalidateQueries({ queryKey: ['auth'] }),
      ]);
      navigate.push(`/${LINK.ORDERS}/${result.order._id}?placed=1`);
    } catch {
      setSubmitError('Network error while placing order. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isAuthLoading) {
    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28">
        <div className="py-16 text-center font-noto text-muted-foreground">
          Checking your session...
        </div>
      </ContentWrapper>
    );
  }

  if (!user) {
    const returnUrl = `/${LINK.CHECKOUT}/${LINK.BILLING_DETAILS}`;

    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28">
        <div className="mb-8">
          <CustomBreadcrumb />
        </div>
        <Card className="max-w-lg mx-auto shadow-md">
          <CardHeader className="text-center space-y-2">
            <Lock className="mx-auto h-10 w-10 text-primary" />
            <CardTitle className="text-3xl font-playfair font-bold">
              Sign in required to place an order
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-sm text-muted-foreground font-noto">
              You can browse and build your cart freely, and sign in with Google
              or email and password when you are ready to complete checkout.
              Your cart items stay saved.
            </p>
            {authError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 font-noto text-left"
              >
                {authError}
              </div>
            )}
            <div className="flex flex-col gap-3 pt-2">
              <Button asChild className="w-full font-poppins text-white">
                <Link
                  href={`/${LINK.LOGIN}?redirect=${encodeURIComponent(
                    returnUrl,
                  )}`}
                >
                  Sign In with Email & Password
                </Link>
              </Button>
              <GoogleSignInButton
                redirectPath={returnUrl}
                onError={setAuthError}
              />
              <p className="text-xs text-muted-foreground font-noto pt-1">
                New here?{' '}
                <Link
                  href={`/${LINK.REGISTER}?redirect=${encodeURIComponent(
                    returnUrl,
                  )}`}
                  className="text-primary font-semibold hover:underline"
                >
                  Create an account
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </ContentWrapper>
    );
  }

  if (cartItems.length === 0) {
    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28">
        <div className="mb-8">
          <CustomBreadcrumb />
        </div>
        <div className="rounded-lg border border-dashed p-12 text-center space-y-4">
          <ShoppingBag className="mx-auto h-12 w-12 text-muted-foreground" />
          <h2 className="text-2xl font-playfair font-bold">
            Your cart is empty
          </h2>
          <Button
            onClick={() => navigate.push(`/${LINK.PRODUCT}`)}
            className="font-poppins text-white"
          >
            Browse Products
          </Button>
        </div>
      </ContentWrapper>
    );
  }

  return (
    <>
      {isSubmitting && <Loader variant="order" />}
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28">
        <div className="mb-12">
          <CustomBreadcrumb />
        </div>
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="grid grid-cols-1 md:grid-cols-[4fr_3fr] gap-16"
        >
          {/* Left Section: Payment & Billing Details */}
          <div>
            <div className="mb-12">
              <h2 className="text-3xl font-playfair font-bold mb-6">
                Select Payment Method
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {paymentMethods.map((method, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={selectedMethod === method.name}
                    className={cn(
                      'flex flex-col items-center justify-center p-4 h-28 w-full border shadow-sm hover:shadow-md transition-all text-center text-sm font-playfair font-bold rounded-md',
                      method.disable
                        ? 'bg-slate-100 cursor-not-allowed opacity-60'
                        : '',
                      selectedMethod === method.name
                        ? 'bg-primary text-white border-primary ring-2 ring-primary/25'
                        : 'bg-white hover:border-primary/50',
                    )}
                    disabled={method.disable}
                    onClick={() => {
                      setSelectedMethod(method.name);
                      setSubmitError(null);
                    }}
                  >
                    <div className="text-2xl pb-2">{method.icon}</div>
                    {method.name}
                  </button>
                ))}
              </div>
            </div>

            <h2 className="text-3xl font-playfair font-bold mb-8">
              Shipping & Billing Details
            </h2>
            <div className="flex flex-col sm:flex-row gap-6 w-full mb-8">
              {renderFields(['first_name', 'last_name'])}
            </div>

            <div className="space-y-8 mb-8">
              {renderFields(['address', 'phone', 'email'])}
            </div>

            <div className="flex flex-col md:flex-row gap-6 w-full mt-6">
              {renderFields(['country', 'state', 'zip'])}
            </div>
          </div>

          {/* Right Section: Order Summary */}
          <div>
            <div className="border rounded-lg p-8 bg-gray-50 font-noto shadow-md space-y-5">
              <h4 className="text-2xl font-semibold font-playfair">
                Order Summary
              </h4>

              <div className="space-y-2 border-b pb-4">
                {cartItems.map((ci) => {
                  const unitPrice = ci.item?.price?.totalAmount?.value ?? 0;

                  return (
                    <div
                      key={ci.item._id}
                      className="flex justify-between text-sm gap-4"
                    >
                      <span className="truncate">
                        {ci.item.name} × {ci.quantity}
                      </span>
                      <span className="font-medium shrink-0">
                        ${(unitPrice * ci.quantity).toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2 text-sm">
                  <MdDiscount className="w-5 h-5" /> Promo Code
                </span>
                <div className="w-48">
                  <RhfTextField
                    control={control}
                    name="promo_code"
                    className="bg-white"
                    placeholder="SAVE10"
                  />
                </div>
              </div>

              <div className="space-y-2 text-sm pt-2">
                <div className="flex justify-between">
                  <span>Items Total</span>
                  <span>${summary.itemsTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Shipping and Handling</span>
                  <span>
                    {summary.shippingFee === 0
                      ? 'Free'
                      : `$${summary.shippingFee.toFixed(2)}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Estimated Tax (8%)</span>
                  <span>${summary.tax.toFixed(2)}</span>
                </div>
                {summary.discount > 0 && (
                  <div className="flex justify-between text-primary">
                    <span>Discount ({summary.appliedPromoCode})</span>
                    <span>-${summary.discount.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-between border-t pt-3 text-base font-bold">
                <span>Order Total</span>
                <span>${summary.orderTotal.toFixed(2)}</span>
              </div>

              <div className="rounded-md bg-white border p-3 text-xs text-gray-700 space-y-1">
                <p className="font-semibold flex items-center gap-1.5 text-primary">
                  <Calendar className="h-4 w-4" />
                  Estimated Delivery (3–7 working days)
                </p>
                <p>
                  {formatDisplayDate(deliveryPreview.estimatedDeliveryStart)} –{' '}
                  {formatDisplayDate(deliveryPreview.estimatedDeliveryEnd)}
                </p>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {submitError}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-48 text-white py-2 px-4 rounded-lg font-poppins"
                >
                  {isSubmitting ? 'Placing Order...' : 'Place Order'}
                </Button>
              </div>
            </div>
          </div>
        </form>
      </ContentWrapper>
    </>
  );
};

const BillingDetails = () => {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <BillingDetailsContent />
    </Suspense>
  );
};

export default BillingDetails;
