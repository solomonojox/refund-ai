import { ArrayMaxSize, IsArray, IsIn, IsNumber, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';

export class CreateRefundDto {
  @IsString() @MaxLength(20) customerId: string;
  @IsString() @MaxLength(20) orderId: string;

  /** Optional: which line items the customer is claiming for. Omitted = whole order. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true })
  itemSkus?: string[];

  // Hard cap is enforced (and reported) by the message guard; this is just a request-size backstop.
  @IsString() @Length(3, 4000) message: string;
}

export class ResolveRefundDto {
  @IsIn(['approved', 'denied']) decision: 'approved' | 'denied';
  @IsString() @Length(3, 500) note: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) refundAmount?: number;
}

export class LoginDto {
  @IsString() @MaxLength(200) email: string;
  @IsString() @MaxLength(200) password: string;
}
