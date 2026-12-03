const mongoose = require("mongoose");

const LangStringSchema = new mongoose.Schema(
  {
    es: { type: String, default: "" },
    en: { type: String, default: "" },
    fr: { type: String, default: "" },
  },
  { _id: false }
);

const discountSchema = new mongoose.Schema(
  {
    name: {
      type: LangStringSchema,
      required: true,
    },

    description: {
      type: LangStringSchema,
      default: () => ({ es: "", en: "", fr: "" }),
    },

    percentage: { type: Number, default: 0 },
    amount: { type: Number, default: 0 },

    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },

    active: { type: Boolean, default: true },

    type: {
      type: String,
      enum: ["course", "formation", "book", "both", "all"],
      default: "course",
    },

    targetIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
      },
    ],

    targetItems: [
      {
        _id: { type: String, required: true },
        title: {
          type: LangStringSchema,
          required: true,
        },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Discount", discountSchema);
