// main.ts - Configuração CORS completa
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import * as dotenv from 'dotenv';
import { AppModule } from './app.module';
import { CircularSerializerInterceptor } from './circular-serializer.interceptor';

dotenv.config();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Configuração CORS mais específica e permissiva
  app.enableCors({
    origin: (origin, callback) => {
      // Permitir requisições sem origin (Postman, aplicações server-side)
      if (!origin) return callback(null, true);

      // Lista de origens permitidas
      const allowedOrigins = [
        'https://resend.baby',
        'http://127.0.0.1:5500',
        'http://127.0.0.1:5502',
        'http://localhost:3000',
        'http://localhost:3001',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3001',
        'https://localhost:3000',
        'https://localhost:3001',
      ];

      // Permitir qualquer origem em desenvolvimento
      if (process.env.NODE_ENV === 'development') {
        return callback(null, true);
      }

      // Verificar se a origem está na lista permitida
      if (allowedOrigins.indexOf(origin) !== -1) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Origin',
      'X-Requested-With',
      'Content-Type',
      'Accept',
      'Authorization',
      'X-XSRF-TOKEN',
    ],
    exposedHeaders: ['X-Total-Count'],
    maxAge: 86400, // 24 horas
  });

  // Configura o adaptador WebSocket
  app.useWebSocketAdapter(new IoAdapter(app));

  // Adiciona o interceptor global para resolver problemas de serialização circular
  app.useGlobalInterceptors(new CircularSerializerInterceptor());

  // Obtém a porta do ambiente ou usa 8000 como fallback
  const port = process.env.PORT || 8000;
  await app.listen(port);

  console.log(`Application is running on: ${await app.getUrl()}`);
  console.log(`WebSocket server is running on port ${port}`);
  console.log(
    `CORS enabled for development mode: ${process.env.NODE_ENV === 'development'}`,
  );
}
bootstrap();
