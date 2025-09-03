import { Handler, Context } from 'aws-lambda';
import serverlessExpress from '@vendia/serverless-express';
import { ExpressAdapter } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import express from 'express';
import { CircularSerializerInterceptor } from './circular-serializer.interceptor';

let cachedServer: any;

const bootstrapServer = async () => {
  const expressApp = express();
  const adapter = new ExpressAdapter(expressApp);
  const app = await NestFactory.create(AppModule, adapter);
  app.enableCors();

  // Adiciona o interceptor global para resolver problemas de serialização circular
  app.useGlobalInterceptors(new CircularSerializerInterceptor());

  await app.init();
  return expressApp;
};

export default async function handler(event: any, context: Context) {
  if (!cachedServer) {
    const expressApp = await bootstrapServer();
    cachedServer = serverlessExpress({ app: expressApp });
  }
  return cachedServer(event, context);
}
