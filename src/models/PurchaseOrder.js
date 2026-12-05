const mongoose = require("mongoose");

const purchaseItemSchema = new mongoose.Schema(
  {
    id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    type: {
      type: String,
      enum: ["course", "formation", "book"],
      required: true,
    },

    title: {
      type: String,
      required: true,
    },

    originalPrice: {
      type: Number,
      required: true,
    },

    price: {
      type: Number,
      required: true,
    },

    savings: {
      type: Number,
      default: 0,
    },

    unitAmount: {
      type: Number,
      required: true,
    },

    discountId: {
      type: String,
      default: null,
    },

    discountName: {
      type: String,
      default: "",
    },

    discountPercentage: {
      type: Number,
      default: 0,
    },

    qty: {
      type: Number,
      default: 1,
    },
  },
  { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    items: {
      type: [purchaseItemSchema],
      required: true,
    },

    subtotalCents: {
      type: Number,
      required: true,
    },

    savingsCents: {
      type: Number,
      default: 0,
    },

    totalCents: {
      type: Number,
      required: true,
    },

    currency: {
      type: String,
      default: "eur",
    },

    isTest: {
      type: Boolean,
      default: null,
    },

    language: {
      type: String,
      enum: ["es", "en", "fr"],
      default: "es",
    },

    status: {
      type: String,
      enum: ["pending", "paid", "cancelled"],
      default: "pending",
    },

    paymentIntentId: {
      type: String,
      default: null,
    },

    checkoutSessionId: {
      type: String,
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    emailSentAt: {
      type: Date,
      default: null,
    },
    emailSendingAt: {
      type: Date,
      default: null,
    },

    emailSendingToken: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PurchaseOrder", purchaseOrderSchema);
