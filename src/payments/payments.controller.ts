import { Body, Controller, Headers, HttpCode, Param, Post, RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PaymentsService } from './payments.service';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { CurrentUser, RequirePermissions, RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { RefundDto, VerifyPaymentDto, CreateOrderDto } from './dto/payment.dto';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}
  @Post('order') order(@Body() dto: CreateOrderDto, @Headers('idempotency-key') key: string) { return this.payments.createOrder(dto, key); }
  @Post('verify') verify(@Body() dto: VerifyPaymentDto) { return this.payments.verifyCheckout(dto); }
  @Post('webhook/razorpay') @HttpCode(200) webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') signature: string, @Headers('x-razorpay-event-id') eventId?: string) { return this.payments.processWebhook(eventId, signature, req.rawBody ?? Buffer.from(JSON.stringify(req.body))); }
  @Post('refund') @UseGuards(SessionGuard, RolesGuard) @RequireRoles('ADMIN','FINANCE') @RequirePermissions('payments.refund') refund(@Body() dto: RefundDto, @CurrentUser() actor: AuthPrincipal) { return this.payments.refund(dto.paymentId, dto.amount, dto.reason, dto.idempotencyKey, actor); }
  @Post('admin/:paymentId/reconcile') @UseGuards(SessionGuard,RolesGuard) @RequireRoles('ADMIN','FINANCE') @RequirePermissions('finance.reconcile') reconcile(@Param('paymentId') paymentId:string){return this.payments.enqueueReconcile(paymentId)}
}
