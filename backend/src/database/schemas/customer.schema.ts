import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CustomerDocument = HydratedDocument<Customer>;

@Schema({ _id: false })
export class PriorRefund {
  @Prop({ required: true }) orderId: string;
  @Prop({ required: true }) amount: number;
  @Prop({ required: true }) date: Date;
}
const PriorRefundSchema = SchemaFactory.createForClass(PriorRefund);

@Schema({ collection: 'customers', timestamps: true })
export class Customer {
  @Prop({ required: true, unique: true, index: true }) customerId: string;
  @Prop({ required: true }) name: string;
  @Prop({ required: true, unique: true }) email: string;
  @Prop({ enum: ['standard', 'vip'], default: 'standard' }) tier: 'standard' | 'vip';
  @Prop({ required: true }) memberSince: Date;
  @Prop({ default: false }) chargebackHistory: boolean;
  @Prop({ type: [PriorRefundSchema], default: [] }) priorRefunds: PriorRefund[];
  /** Demo/test-matrix hint only; never sent to the LLM. */
  @Prop() demoScenario?: string;
}
export const CustomerSchema = SchemaFactory.createForClass(Customer);
