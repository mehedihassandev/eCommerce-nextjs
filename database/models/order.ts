import { model, models, Schema } from 'mongoose';

import { ORDER_STATUS_VALUES, REFUND_STATUS_VALUES } from '@/lib/order-utils';

const OrderItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Products',
      required: true,
    },
    name: { type: String, required: true },
    brand: { type: String, default: '' },
    imageUrl: { type: String, default: '' },
    color: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD' },
  },
  { _id: false },
);

const OrderShippingAddressSchema = new Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    state: { type: String, required: true },
    zip: { type: String, required: true },
    country: { type: String, required: true },
  },
  { _id: false },
);

const OrderPricingSchema = new Schema(
  {
    itemsTotal: { type: Number, required: true },
    shippingFee: { type: Number, required: true },
    tax: { type: Number, required: true },
    discount: { type: Number, required: true },
    orderTotal: { type: Number, required: true },
    currency: { type: String, default: 'USD' },
  },
  { _id: false },
);

const OrderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    items: { type: [OrderItemSchema], required: true },
    shippingAddress: { type: OrderShippingAddressSchema, required: true },
    paymentMethod: { type: String, required: true },
    promoCode: { type: String, default: '' },
    pricing: { type: OrderPricingSchema, required: true },
    status: {
      type: String,
      enum: ORDER_STATUS_VALUES,
      default: 'placed',
    },
    refundStatus: {
      type: String,
      enum: REFUND_STATUS_VALUES,
      default: 'none',
    },
    activeRefundRequestId: { type: String, default: null },
    refundedAt: { type: Date, default: null },
    refundApprovedBy: { type: String, default: '' },
    refundAmount: { type: Number, default: null },
    refundReason: { type: String, default: '' },
    refundRejectedBy: { type: String, default: '' },
    refundRejectionNote: { type: String, default: '' },
    placedAt: { type: Date, required: true, default: Date.now },
    estimatedDeliveryStart: { type: Date, required: true },
    estimatedDeliveryEnd: { type: Date, required: true },
  },
  {
    timestamps: true,
  },
);

const Order = models.Order || model('Order', OrderSchema);

export default Order;
