import { model, models, Schema } from 'mongoose';

const ShippingAddressSchema = new Schema(
  {
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    address: { type: String, default: '' },
    state: { type: String, default: '' },
    zip: { type: String, default: '' },
    country: { type: String, default: '' },
  },
  { _id: false },
);

const UserSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: false, select: false },
    name: { type: String, trim: true, default: '' },
    avatar: { type: String, default: '' },
    provider: {
      type: String,
      enum: ['credentials', 'google'],
      default: 'credentials',
    },
    googleId: { type: String, sparse: true, unique: true },
    firebaseUid: { type: String, sparse: true, unique: true },
    phone: { type: String, default: '' },
    shippingAddress: { type: ShippingAddressSchema, default: () => ({}) },
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  },
);

const User = models.User || model('User', UserSchema);

export default User;
