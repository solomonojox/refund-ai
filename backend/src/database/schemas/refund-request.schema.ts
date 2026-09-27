import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RefundRequestDocument = HydratedDocument<RefundRequest>;

export interface AuditEntry {
  at: Date;
  actor: 'customer' | 'guard' | 'analyzer' | 'llm' | 'policy_engine' | 'composer' | 'admin' | 'system';
  event: string;
  detail?: string;
}

@Schema({ collection: 'refund_requests', timestamps: true })
export class RefundRequest {
  @Prop({ required: true, unique: true, index: true }) requestId: string;
  @Prop({ required: true, index: true }) customerId: string;
  @Prop({ required: true }) customerName: string;
  @Prop({ required: true, index: true }) orderId: string;
  @Prop({ type: [String], default: [] }) itemSkus: string[];
  /** Sanitized customer message (what the guard let through). */
  @Prop({ required: true }) message: string;

  @Prop({ type: Object, required: true })
  analysis: { reason: string; confidence: number; suspicious: boolean; flags: string[]; source: string; summary?: string };

  /** Current decision (changes if a human resolves an escalation). */
  @Prop({ required: true, enum: ['approved', 'denied', 'escalated'], index: true }) decision: string;
  /** What the policy engine originally decided. Never overwritten. */
  @Prop({ required: true, enum: ['approved', 'denied', 'escalated'] }) initialDecision: string;
  @Prop({ enum: ['closed', 'pending_review'], default: 'closed', index: true }) status: string;

  @Prop({ default: 0 }) refundAmount: number;
  @Prop({ type: [String], default: [] }) eligibleSkus: string[];
  @Prop({ type: [String], default: [] }) reasonCodes: string[];
  @Prop({ type: [Object], default: [] }) ruleTrace: { rule: string; result: string; detail: string }[];
  @Prop({ required: true }) policyVersion: string;

  @Prop({ required: true }) customerReply: string;
  @Prop() followUpReply?: string;

  @Prop({ type: [Object], default: [] }) audit: AuditEntry[];
  @Prop({ type: Object }) resolution?: { by: string; decision: string; note: string; at: Date; refundAmount: number };
}
export const RefundRequestSchema = SchemaFactory.createForClass(RefundRequest);
RefundRequestSchema.index({ createdAt: -1 });
