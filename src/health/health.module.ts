import { Controller, Get, HttpCode, Module, ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../security/security.decorators';
import { PrismaService } from '../database/prisma.module';

@Controller({ version: VERSION_NEUTRAL })
export class RootController {
  @Public()
  @Get()
  root() {
    return {
      service: 'Kathir Travels API',
      status: 'running',
      health: '/api/v1/health/ready',
      docs: '/api/docs',
      webApp: 'http://localhost:3000',
    };
  }

  @Public()
  @Get('favicon.ico')
  @HttpCode(204)
  favicon() {}
}

@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe' })
  live() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking PostgreSQL connectivity' })
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ready',
        database: 'connected',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'degraded',
        database: 'unreachable',
        timestamp: new Date().toISOString(),
      });
    }
  }
}

@Module({ controllers: [RootController, HealthController] })
export class HealthModule {}
