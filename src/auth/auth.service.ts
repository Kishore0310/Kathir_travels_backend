import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { OtpPurpose, Prisma, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.module';
import { SessionService } from '../security/session.service';
import { OtpService } from './otp.service';
import type { ChangePasswordDto, LoginDto, RegisterDto, UpdateProfileDto, VerifyOtpDto } from './dto/request-otp.dto';
@Injectable()
export class AuthService {
  constructor(private readonly otp:OtpService,private readonly prisma:PrismaService,private readonly sessions:SessionService){}
  private formatProfile(user:{id:string;displayName:string;phone:string;email:string|null;city:string|null;savedPickupAddress:string|null;emergencyContact:string|null;role:UserRole;createdAt:Date;passwordHash?:string|null}){
    return {id:user.id,name:user.displayName,displayName:user.displayName,phone:user.phone,email:user.email,city:user.city,savedPickupAddress:user.savedPickupAddress,emergencyContact:user.emergencyContact,role:user.role,hasPassword:Boolean(user.passwordHash),createdAt:user.createdAt.toISOString()};
  }
  requestGuestOtp(phone:string,purpose:OtpPurpose){if(purpose!==OtpPurpose.CUSTOMER_BOOKING&&purpose!==OtpPurpose.CUSTOMER_LOOKUP)throw new UnauthorizedException('Invalid customer OTP purpose.');return this.otp.request(phone,purpose)}
  verifyGuestOtp(input:VerifyOtpDto){return this.otp.verify(input.challengeId,input.code)}
  async registerCustomer(dto:RegisterDto){
    const phone=this.otp.normalizePhone(dto.phone);
    const email=dto.email?.trim().toLowerCase()||null;
    const passwordHash=await argon2.hash(dto.password);
    try{
      const user=await this.prisma.$transaction(async tx=>{
        const created=await tx.user.create({data:{phone,email,displayName:dto.name.trim(),passwordHash,role:UserRole.CUSTOMER}});
        await tx.booking.updateMany({where:{userId:null,contact:{phone}},data:{userId:created.id}});
        return created;
      });
      const session=await this.sessions.create(user);
      return {session,profile:this.formatProfile(user)};
    }catch(error){
      if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002'){
        throw new ConflictException('An account with this mobile number or email already exists.');
      }
      throw error;
    }
  }
  async loginWithPassword(dto:LoginDto,allowedRoles:UserRole[]){
    const raw=dto.identifier.trim();
    const isEmail=raw.includes('@');
    const where=isEmail?{email:raw.toLowerCase()}:{phone:this.otp.normalizePhone(raw)};
    const user=await this.prisma.user.findUnique({where,include:{driver:{include:{vehicle:true}},roleBindings:{include:{role:{include:{permissions:{include:{permission:true}}}}}}}});
    if(!user||!user.isActive||!user.passwordHash)throw new UnauthorizedException('Invalid mobile/email or password.');
    const valid=await argon2.verify(user.passwordHash,dto.password);
    if(!valid)throw new UnauthorizedException('Invalid mobile/email or password.');
    if(!allowedRoles.includes(user.role)){
      if(user.role===UserRole.DRIVER)throw new UnauthorizedException('Driver accounts must sign in through the Driver Portal to accept rides.');
      throw new UnauthorizedException('This account is not enabled for this portal.');
    }
    if(user.role===UserRole.DRIVER&&(!user.driver||user.driver.approval!=='APPROVED'))throw new UnauthorizedException('Driver account is not approved.');
    const session=await this.sessions.create(user);
    return {session,user,profile:this.formatProfile(user),permissions:user.roleBindings.flatMap(binding=>binding.role.permissions.map(p=>p.permission.key))};
  }
  async getProfile(userId:string){
    const user=await this.prisma.user.findUnique({where:{id:userId}});
    if(!user)throw new NotFoundException('User not found.');
    const bookings=await this.prisma.booking.findMany({
      where:{OR:[{userId:user.id},{contact:{phone:user.phone}}]},
      include:{vehicle:true,assignedDriver:{include:{user:true}}},
      orderBy:{createdAt:'desc'},
      take:25,
    });
    return {
      ...this.formatProfile(user),
      bookings:bookings.map(b=>({
        id:b.id,
        reference:b.reference,
        status:b.status,
        type:b.type,
        pickup:b.pickupAddress,
        destination:b.dropAddress,
        pickupAt:b.pickupAt.toISOString(),
        vehicleCategory:b.category,
        vehicleRegistration:b.vehicle?.registration??null,
        driverName:b.assignedDriver?.user.displayName??null,
        totalFare:Number(b.totalFare),
        paymentStatus:b.paymentStatus,
        createdAt:b.createdAt.toISOString(),
      })),
    };
  }
  async getProfileBooking(userId:string,reference:string){
    const user=await this.prisma.user.findUnique({where:{id:userId},select:{id:true,phone:true}});
    if(!user)throw new NotFoundException('User not found.');
    const b=await this.prisma.booking.findFirst({
      where:{reference:reference.toUpperCase(),OR:[{userId:user.id},{contact:{phone:user.phone}}]},
      include:{contact:true,vehicle:true,assignedDriver:{include:{user:true}}},
    });
    if(!b)throw new NotFoundException('Booking not found.');
    return {
      reference:b.reference,
      status:b.status,
      pickup:b.pickupAddress,
      destination:b.dropAddress,
      pickupAt:b.pickupAt.toISOString(),
      returnAt:b.returnAt?.toISOString()??null,
      type:b.type,
      passengerCount:b.passengerCount,
      luggage:b.luggageRequirement,
      vehicleCategory:b.category,
      vehicleRegistration:b.vehicle?.registration??null,
      driver:b.assignedDriver?{name:b.assignedDriver.user.displayName,phone:b.assignedDriver.user.phone,vehicleRegistration:b.vehicle?.registration??''}:null,
      customerName:b.contact.name,
      estimatedFare:Number(b.totalFare),
      paymentStatus:b.paymentStatus,
    };
  }
  async updateProfile(userId:string,dto:UpdateProfileDto){
    const email=dto.email===undefined?undefined:(dto.email.trim().toLowerCase()||null);
    try{
      const updated=await this.prisma.user.update({
        where:{id:userId},
        data:{
          displayName:dto.displayName?.trim(),
          email,
          city:dto.city===undefined?undefined:(dto.city.trim()||null),
          savedPickupAddress:dto.savedPickupAddress===undefined?undefined:(dto.savedPickupAddress.trim()||null),
          emergencyContact:dto.emergencyContact===undefined?undefined:(dto.emergencyContact.trim()||null),
        },
      });
      return this.formatProfile(updated);
    }catch(error){
      if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002'){
        throw new ConflictException('That email address is already in use.');
      }
      throw error;
    }
  }
  async changePassword(userId:string,dto:ChangePasswordDto){
    const user=await this.prisma.user.findUnique({where:{id:userId}});
    if(!user)throw new NotFoundException('User not found.');
    if(user.passwordHash){
      if(!dto.currentPassword)throw new UnauthorizedException('Current password is required.');
      const ok=await argon2.verify(user.passwordHash,dto.currentPassword);
      if(!ok)throw new UnauthorizedException('Current password is incorrect.');
    }
    const passwordHash=await argon2.hash(dto.newPassword);
    await this.prisma.user.update({where:{id:userId},data:{passwordHash}});
    return {updated:true};
  }
  async staffLogin(input:VerifyOtpDto,role:UserRole,purpose:OtpPurpose){const verified=await this.otp.verify(input.challengeId,input.code);if(verified.purpose!==purpose)throw new UnauthorizedException('OTP challenge purpose does not match.');const user=await this.prisma.user.findUnique({where:{phone:verified.phone},include:{driver:true,roleBindings:{include:{role:{include:{permissions:{include:{permission:true}}}}}}}});if(!user||!user.isActive)throw new UnauthorizedException('Account is not active.');if(role===UserRole.DRIVER&&(!user.driver||user.driver.approval!=='APPROVED'))throw new UnauthorizedException('Driver account is not approved.');if(role===UserRole.ADMIN&&![UserRole.ADMIN,UserRole.SUPPORT,UserRole.FINANCE,UserRole.DISPATCH].some(r=>r===user.role))throw new UnauthorizedException('Administrator access is not enabled.');if(role===UserRole.DRIVER&&user.role!==UserRole.DRIVER)throw new UnauthorizedException('Driver access is not enabled.');const session=await this.sessions.create(user);return {session,user,permissions:user.roleBindings.flatMap(binding=>binding.role.permissions.map(p=>p.permission.key))}}
  async logout(sessionId:string){await this.sessions.revoke(sessionId)}
}
