import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Customer } from '../database/schemas/customer.schema';
import { Order } from '../database/schemas/order.schema';

/**
 * Demo-only public endpoints: the customer is picked from a dropdown instead of logging in.
 * In production these would sit behind customer authentication.
 */
@Controller('customers')
export class CustomersController {
  constructor(
    @InjectModel(Customer.name) private customers: Model<Customer>,
    @InjectModel(Order.name) private orders: Model<Order>,
  ) {}

  @Get()
  list() {
    return this.customers.find().sort({ customerId: 1 }).select('customerId name email tier demoScenario -_id').lean();
  }

  @Get(':customerId/orders')
  async ordersFor(@Param('customerId') customerId: string) {
    if (!(await this.customers.exists({ customerId }))) throw new NotFoundException('Customer not found');
    return this.orders
      .find({ customerId })
      .sort({ placedAt: -1 })
      .select('-_id -__v -carrierNotes -createdAt -updatedAt')
      .lean();
  }
}
