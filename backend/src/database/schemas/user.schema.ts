import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

/** Support/admin staff accounts. Customers are not users; they are picked from the demo dropdown. */
@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ required: true, unique: true }) email: string;
  @Prop({ required: true }) passwordHash: string;
  @Prop({ default: 'admin' }) role: string;
}
export const UserSchema = SchemaFactory.createForClass(User);
