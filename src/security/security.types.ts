import type { UserRole } from '@prisma/client';
export type AuthPrincipal={id:string;phone:string;role:UserRole;driverId?:string;permissions:string[];sessionId:string};
