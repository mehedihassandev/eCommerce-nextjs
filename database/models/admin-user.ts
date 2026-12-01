import { model, models, Schema } from 'mongoose';

const AdminUserSchema = new Schema(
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
    name: { type: String, required: true, trim: true },
    password: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['super_admin', 'admin'],
      default: 'admin',
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    invitedByEmail: { type: String, default: '' },
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  },
);

const AdminUser = models.AdminUser || model('AdminUser', AdminUserSchema);

export default AdminUser;
