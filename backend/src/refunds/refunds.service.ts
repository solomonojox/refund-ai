import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { CLAIM_ANALYZER, ClaimAnalyzer } from '../claims/claim-analyzer';
import { inspectMessage } from '../claims/message-guard';
import { Customer } from '../database/schemas/customer.schema';
import { Order } from '../database/schemas/order.schema';
import { AuditEntry, RefundRequest } from '../database/schemas/refund-request.schema';
import { POLICY } from '../policy/policy.config';
import { evaluateRefund } from '../policy/policy.engine';
import { PolicyCustomer, PolicyOrder } from '../policy/policy.types';
import { CreateRefundDto, ResolveRefundDto } from './dto';
import { LlmReplyGenerator } from './llm-reply-generator';
import { ReplyComposer } from './reply-composer';

const DAY = 86_400_000;

@Injectable()
export class RefundsService {
  private readonly log = new Logger(RefundsService.name);

  constructor(
    @InjectModel(Customer.name) private customers: Model<Customer>,
    @InjectModel(Order.name) private orders: Model<Order>,
    @InjectModel(RefundRequest.name) private requests: Model<RefundRequest>,
    @Inject(CLAIM_ANALYZER) private analyzer: ClaimAnalyzer,
    private replies: LlmReplyGenerator,
    private composer: ReplyComposer,
  ) {}

  /** Customer-facing pipeline: guard -> analyze -> policy engine -> reply -> persist (+ apply refund). */
  async submit(dto: CreateRefundDto) {
    const customer = (await this.customers.findOne({ customerId: dto.customerId }).lean()) as unknown as PolicyCustomer & { name: string };
    if (!customer) throw new NotFoundException('Customer not found');
    const order = (await this.orders.findOne({ orderId: dto.orderId }).lean()) as unknown as PolicyOrder;
    if (!order) throw new NotFoundException('Order not found');

    const now = new Date();
    const requestId = `RR-${randomBytes(4).toString('hex').toUpperCase()}`;
    const audit: AuditEntry[] = [];
    const log = (actor: AuditEntry['actor'], event: string, detail?: string) => audit.push({ at: new Date(), actor, event, detail });

    log('customer', 'REQUEST_RECEIVED', `order ${order.orderId}; items ${dto.itemSkus?.join(', ') || 'whole order'}`);

    // 1. Guard: sanitize + injection heuristics (independent of any LLM).
    const guard = inspectMessage(dto.message);
    log('guard', guard.flags.length ? 'INJECTION_SIGNALS' : 'MESSAGE_CLEAN', guard.flags.length ? guard.flags.join(', ') : guard.truncated ? 'message truncated' : undefined);

    // 2. Analyze the free text into a structured claim (LLM, with rule-based fallback).
    const analysis = await this.analyzer.analyze({
      message: guard.text,
      guardFlags: guard.flags,
      order: {
        orderId: order.orderId,
        status: order.status,
        deliveredAt: order.deliveredAt,
        items: order.items.map((i) => ({ sku: i.sku, name: i.name, unitPrice: i.unitPrice, quantity: i.quantity, type: i.type })),
      },
      now,
    });
    // The LLM can only ADD suspicion; guard flags are always kept.
    const flags = [...new Set([...guard.flags, ...analysis.flags])];
    const suspicious = flags.length > 0;
    const m = analysis.meta;
    if (m?.skipped) log('system', 'LLM_SKIPPED', m.skipped);
    if (m?.fallbackReason) log('system', 'LLM_FALLBACK', m.fallbackReason);
    log(
      analysis.source === 'llm' ? 'llm' : 'analyzer',
      'CLAIM_ANALYZED',
      `source=${analysis.source}${m?.model ? ` (${m.model}, ${m.latencyMs}ms${m.tokens?.input != null ? `, tokens in/out ${m.tokens.input}/${m.tokens.output}` : ''})` : ''}; reason=${analysis.reason}; confidence=${analysis.confidence}; suspicious=${suspicious}${flags.length ? ` [${flags.join(', ')}]` : ''}${analysis.summary ? `; "${analysis.summary}"` : ''}${m?.evidence ? `; evidence: "${m.evidence}"` : ''}${m?.contradiction ? `; conflict: ${m.contradiction}` : ''}`,
    );

    // If the customer did not pick items, let the model narrow the claim to the items they name.
    // (Validated against the order's SKUs; narrowing can only reduce the refund, never grow it.)
    let itemSkus = dto.itemSkus?.length ? dto.itemSkus : undefined;
    if (!itemSkus && analysis.itemSkus?.length && analysis.itemSkus.length < order.items.length) {
      itemSkus = analysis.itemSkus;
      log('llm', 'ITEMS_INFERRED', itemSkus.join(', '));
    }

    // 3. Deterministic policy engine makes the decision.
    const recentApproved = await this.requests.countDocuments({
      customerId: customer.customerId,
      decision: 'approved',
      createdAt: { $gte: new Date(now.getTime() - POLICY.frequentRefunds.lookbackDays * DAY) },
    });
    const result = evaluateRefund({
      customer,
      order,
      claim: { reason: analysis.reason, itemSkus, suspicious, suspicionFlags: flags },
      recentApprovedRefundCount: recentApproved,
      now,
    });
    log('policy_engine', `DECISION_${result.decision.toUpperCase()}`, `codes=${result.reasonCodes.join(', ')}; amount=${result.refundAmount}`);

    // 4. Customer reply (LLM wording, validated; template fallback).
    const reply = await this.replies.generate({ customerName: customer.name, requestId, order, result, customerMessage: guard.text, suspicious });
    log(reply.source === 'llm' ? 'llm' : 'composer', reply.source === 'llm' ? 'REPLY_GENERATED' : 'REPLY_TEMPLATE', reply.note);

    // 5. Side effects: persist the refund on the order for approvals.
    if (result.decision === 'approved') {
      await this.applyRefund(order.orderId, result.eligibleSkus, result.refundAmount);
      log('system', 'REFUND_APPLIED', `${result.refundAmount} on ${order.orderId}`);
    }

    await this.requests.create({
      requestId,
      customerId: customer.customerId,
      customerName: customer.name,
      orderId: order.orderId,
      itemSkus: itemSkus ?? [],
      message: guard.text,
      analysis: { ...analysis, suspicious, flags },
      decision: result.decision,
      initialDecision: result.decision,
      status: result.decision === 'escalated' ? 'pending_review' : 'closed',
      refundAmount: result.refundAmount,
      eligibleSkus: result.eligibleSkus,
      reasonCodes: result.reasonCodes,
      ruleTrace: result.trace,
      policyVersion: result.policyVersion,
      customerReply: reply.text,
      audit,
    });

    this.log.log(`${requestId} ${customer.customerId} ${order.orderId} -> ${result.decision} [${result.reasonCodes.join(',')}]`);
    return { requestId, decision: result.decision, refundAmount: result.decision === 'approved' ? result.refundAmount : 0, reply: reply.text };
  }

  /** Human resolution of an escalated request. */
  async resolve(requestId: string, dto: ResolveRefundDto, adminEmail: string) {
    const req = await this.requests.findOne({ requestId }).lean();
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'pending_review') throw new ConflictException('Request is not awaiting review');

    let amount = 0;
    if (dto.decision === 'approved') {
      amount = dto.refundAmount ?? req.refundAmount;
      if (!(amount > 0)) throw new BadRequestException('Provide a refundAmount to approve this request');
      const order = await this.orders.findOne({ orderId: req.orderId }).lean();
      if (!order) throw new NotFoundException('Order not found');
      if (amount > order.total - order.refundedAmount + 0.001) throw new BadRequestException('Amount exceeds the refundable balance of the order');
      await this.applyRefund(order.orderId, req.eligibleSkus.length ? req.eligibleSkus : req.itemSkus, amount);
    }

    const at = new Date();
    const followUp = this.composer.composeResolution(dto.decision, amount, req.orderId, requestId, dto.note);
    await this.requests.updateOne(
      { requestId },
      {
        $set: { decision: dto.decision, status: 'closed', refundAmount: amount, followUpReply: followUp, resolution: { by: adminEmail, decision: dto.decision, note: dto.note, at, refundAmount: amount } },
        $push: { audit: { at, actor: 'admin', event: `HUMAN_${dto.decision.toUpperCase()}`, detail: `${adminEmail}: ${dto.note}${amount ? ` (amount ${amount})` : ''}` } },
      },
    );
    return this.requests.findOne({ requestId }).select('-_id -__v').lean();
  }

  /**
   * Marks items refunded and bumps the order's refunded amount using compare-and-set on
   * `refundedAmount`, so two concurrent approvals can never refund the same item twice.
   */
  private async applyRefund(orderId: string, skus: string[], amount: number) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const order = await this.orders.findOne({ orderId }).lean();
      if (!order) throw new NotFoundException('Order not found');
      if (order.items.some((i) => skus.includes(i.sku) && i.refunded)) {
        throw new ConflictException('An item on this order has already been refunded');
      }
      const items = order.items.map((i) => (skus.includes(i.sku) ? { ...i, refunded: true } : i));
      const res = await this.orders.updateOne(
        { orderId, refundedAmount: order.refundedAmount },
        {
          $set: {
            items,
            status: items.every((i) => i.refunded) ? 'refunded' : 'partially_refunded',
            refundedAmount: Math.round((order.refundedAmount + amount) * 100) / 100,
          },
        },
      );
      if (res.modifiedCount === 1) return;
    }
    throw new ConflictException('Order was modified concurrently, please retry');
  }

  // ---- admin reads ----
  async list(filter: { decision?: string; status?: string }, page = 1, limit = 25) {
    const q: Record<string, string> = {};
    if (filter.decision) q.decision = filter.decision;
    if (filter.status) q.status = filter.status;
    const [items, total] = await Promise.all([
      this.requests.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select('-_id -__v -audit -ruleTrace').lean(),
      this.requests.countDocuments(q),
    ]);
    return { items, total, page, limit };
  }

  async get(requestId: string) {
    const req = await this.requests.findOne({ requestId }).select('-_id -__v').lean();
    if (!req) throw new NotFoundException('Request not found');
    return req;
  }

  async stats() {
    const [byDecision, pending, flagged, refunded] = await Promise.all([
      this.requests.aggregate([{ $group: { _id: '$decision', count: { $sum: 1 } } }]),
      this.requests.countDocuments({ status: 'pending_review' }),
      this.requests.countDocuments({ 'analysis.suspicious': true }),
      this.requests.aggregate([{ $match: { decision: 'approved' } }, { $group: { _id: null, total: { $sum: '$refundAmount' } } }]),
    ]);
    const c = Object.fromEntries(byDecision.map((d: any) => [d._id, d.count]));
    return {
      total: (c.approved ?? 0) + (c.denied ?? 0) + (c.escalated ?? 0),
      approved: c.approved ?? 0,
      denied: c.denied ?? 0,
      escalated: c.escalated ?? 0,
      pendingReview: pending,
      flaggedSuspicious: flagged,
      totalRefunded: refunded[0]?.total ?? 0,
    };
  }
}
