import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { AuditService } from '../security/audit.service';
import type { AuthPrincipal } from '../security/security.types';
@Injectable()
export class RbacService {
 constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}
 list() { return this.db.role.findMany({ include: { permissions: { include: { permission: true } }, users: { select: { userId: true } } }, orderBy: { name: 'asc' } }); }
 async create(name: string, description?: string) { return this.db.role.create({ data: { name, description } }); }
 async setPermissions(roleId: string, keys: string[], actor: AuthPrincipal) { const role = await this.db.role.findUnique({ where: { id: roleId } }); if (!role) throw new NotFoundException('Role not found.'); return this.db.$transaction(async tx => { const ids = await Promise.all(keys.map(async key => (await tx.permission.upsert({ where: { key }, create: { key }, update: {} })).id)); await tx.rolePermission.deleteMany({ where: { roleId } }); if (ids.length) await tx.rolePermission.createMany({ data: ids.map(permissionId => ({ roleId, permissionId })) }); await this.audit.record({ actorId: actor.id, action: 'rbac.permissions.updated', entityType: 'role', entityId: roleId, metadata: { keys } }); return tx.role.findUnique({ where: { id: roleId }, include: { permissions: { include: { permission: true } } } }); }); }
 async bind(userId: string, roleId: string, actor: AuthPrincipal) { const [user, role] = await Promise.all([this.db.user.findUnique({ where: { id: userId } }), this.db.role.findUnique({ where: { id: roleId } })]); if (!user || !role) throw new NotFoundException('User or role not found.'); await this.db.userRoleBinding.upsert({ where: { userId_roleId: { userId, roleId } }, create: { userId, roleId }, update: {} }); await this.audit.record({ actorId: actor.id, action: 'rbac.user_role.bound', entityType: 'user', entityId: userId, metadata: { roleId } }); return { userId, roleId }; }
 async assertPermission(principal: AuthPrincipal, permission: string) { if (!principal.permissions.includes(permission) && !principal.permissions.includes('*')) throw new ForbiddenException(); }
}
