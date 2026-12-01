import { model, models, Schema } from 'mongoose';

const AdminInviteSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: { type: String, default: '', trim: true },
    role: {
      type: String,
      enum: ['super_admin', 'admin'],
      default: 'admin',
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'AdminUser',
      required: true,
    },
    invitedByEmail: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'revoked'],
      default: 'pending',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

const AdminInvite =
  models.AdminInvite || model('AdminInvite', AdminInviteSchema);

export default AdminInvite;
