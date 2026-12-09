import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HealthModule } from '../src/health/health.module';
import { PrismaService } from '../src/database/prisma.module';
import { PrismaModule } from '../src/database/prisma.module';

describe('health endpoints (e2e)',()=>{
 let app:INestApplication;
 beforeAll(async()=>{const module=await Test.createTestingModule({imports:[HealthModule,PrismaModule]}).overrideProvider(PrismaService).useValue({$queryRaw:jest.fn().mockResolvedValue([{ '?column?':1 }])}).compile();app=module.createNestApplication();app.setGlobalPrefix('api');app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});await app.init()});
 afterAll(async()=>app.close());
 it('returns liveness without exposing private data',async()=>{const res=await request(app.getHttpServer()).get('/api/v1/health').expect(200);expect(res.body.status).toBe('ok');expect(res.body.timestamp).toBeDefined()});
 it('checks the database for readiness',async()=>{await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200)});
});
