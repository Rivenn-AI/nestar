import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { LoggingInterceptor } from './libs/interceptor/Logging.interceptor';
import { graphqlUploadExpress } from 'graphql-upload';
import * as express from 'express';
import { WsAdapter } from '@nestjs/platform-ws';

async function bootstrap() {
	const app = await NestFactory.create(AppModule); // EXPRESS + NEST  AppModule-------> Markaziy model
	app.useGlobalPipes(new ValidationPipe());
	app.useGlobalInterceptors(new LoggingInterceptor());
	app.enableCors({ origin: true, credentials: true }); // boshqa port yoki domain backentga surov yubora olshini ochdik

	app.use(graphqlUploadExpress({ maxFileSize: 150000000, maxFiles: 10 })); //file hajmi 150mb va soni 10 ta, multipart/form-data kurnishida keladi
	app.use('/uploads', express.static('./uploads')); // bu uploads papkasni public qilib beradi

	app.useWebSocketAdapter(new WsAdapter(app));
	await app.listen(process.env.PORT_API ?? 3007);
}
bootstrap();
