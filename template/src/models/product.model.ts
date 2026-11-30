import { Schema, model } from 'mongoose';

// Schema do produto com validações, normalização e referência para Category (referencing).
// Tags pequenas são incorporadas diretamente no documento (embedding).
const productSchema = new Schema(
  {
    nome: {
      type: String,
      required: [true, 'Nome é obrigatório.'],
      trim: true,
      minlength: [2, 'Nome deve ter pelo menos 2 caracteres.'],
      maxlength: [100, 'Nome deve ter no máximo 100 caracteres.'],
    },
    descricao: {
      type: String,
      trim: true,
      maxlength: [500, 'Descrição deve ter no máximo 500 caracteres.'],
    },
    preco: {
      type: Number,
      required: [true, 'Preço é obrigatório.'],
      min: [0, 'Preço não pode ser negativo.'],
    },
    estoque: {
      type: Number,
      required: [true, 'Estoque é obrigatório.'],
      default: 0,
      min: [0, 'Estoque não pode ser negativo.'],
      validate: {
        validator: Number.isInteger,
        message: 'Estoque deve ser um número inteiro.',
      },
    },
    ativo: { type: Boolean, default: true },
    categoriaId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Categoria é obrigatória.'],
    },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
      default: [],
    },
  },
  { timestamps: true },
);

// Índices compostos para consultas recorrentes por categoria/situação e faixa de preço/situação.
productSchema.index({ categoriaId: 1, ativo: 1 });
productSchema.index({ ativo: 1, preco: 1 });

export const Product = model('Product', productSchema);
