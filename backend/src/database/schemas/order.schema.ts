import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

@Schema({ _id: false })
export class OrderItem {
  @Prop({ required: true }) sku: string;
  @Prop({ required: true }) name: string;
  @Prop({ enum: ['physical', 'digital'], default: 'physical' }) type: 'physical' | 'digital';
  @Prop({ required: true }) unitPrice: number;
  @Prop({ default: 1 }) quantity: number;
  @Prop({ default: false }) finalSale: boolean;
  @Prop({ default: false }) refunded: boolean;
}
const OrderItemSchema = SchemaFactory.createForClass(OrderItem);

@Schema({ collection: 'orders', timestamps: true })
export class Order {
  @Prop({ required: true, unique: true, index: true }) orderId: string;
  @Prop({ required: true, index: true }) customerId: string;
  @Prop({ required: true }) placedAt: Date;
  @Prop({ type: Date, default: null }) deliveredAt: Date | null;
  @Prop({ type: Date, default: null }) estimatedDelivery: Date | null;
  @Prop({
    enum: ['processing', 'shipped', 'delivered', 'refunded', 'partially_refunded', 'cancelled'],
    required: true,
  })
  status: string;
  @Prop({ type: [OrderItemSchema], required: true }) items: OrderItem[];
  @Prop({ required: true }) total: number;
  @Prop({ default: 'USD' }) currency: string;
  @Prop({ default: 0 }) refundedAmount: number;
  @Prop() carrierNotes?: string;
}
export const OrderSchema = SchemaFactory.createForClass(Order);
