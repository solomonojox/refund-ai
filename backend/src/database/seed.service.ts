import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { Customer } from './schemas/customer.schema';
import { Order } from './schemas/order.schema';
import { User } from './schemas/user.schema';
import { RefundRequest } from './schemas/refund-request.schema';
import { buildSeedData } from './seed.data';

/**
 * Idempotent seeding on startup:
 *  - demo customers/orders are inserted only if the collections are empty
 *  - the admin account is upserted from ADMIN_EMAIL / ADMIN_PASSWORD
 * Dates are generated relative to "now" so return-window scenarios never go stale.
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly log = new Logger(SeedService.name);

  constructor(
    private readonly cfg: ConfigService,
    @InjectModel(Customer.name) private customers: Model<Customer>,
    @InjectModel(Order.name) private orders: Model<Order>,
    @InjectModel(User.name) private users: Model<User>,
    @InjectModel(RefundRequest.name) private requests: Model<RefundRequest>,
  ) {}

  async onApplicationBootstrap() {
    await this.seedCatalog();
    await this.seedAdmin();
  }

  private async seedCatalog() {
    if ((await this.customers.estimatedDocumentCount()) > 0) {
      this.log.log('Customers already present, skipping demo seed');
      return;
    }
    const { customers, orders } = buildSeedData(new Date());
    await this.customers.insertMany(customers);
    await this.orders.insertMany(orders);
    this.log.log(`Seeded ${customers.length} customers and ${orders.length} orders`);
  }

  /** Wipes demo data and refund history, then reseeds with fresh relative dates. */
  async reset() {
    await Promise.all([this.customers.deleteMany({}), this.orders.deleteMany({}), this.requests.deleteMany({})]);
    await this.seedCatalog();
    return { customers: await this.customers.countDocuments(), orders: await this.orders.countDocuments() };
  }

  private async seedAdmin() {
    const email = this.cfg.get<string>('ADMIN_EMAIL', 'admin@worknoon.test');
    const password = this.cfg.get<string>('ADMIN_PASSWORD', 'Admin123!');
    const passwordHash = await bcrypt.hash(password, 10);
    await this.users.updateOne({ email }, { $set: { passwordHash, role: 'admin' } }, { upsert: true });
    this.log.log(`Admin account ready: ${email}`);
  }
}
