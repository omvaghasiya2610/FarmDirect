import 'dotenv/config';
import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { validateIntegrationConfig } from './config/validateEnv.js';
import { initializeRazorpaySDK } from './services/paymentService.js';

const PORT = process.env.PORT || 5001;

const startServer = async () => {
  validateIntegrationConfig({ log: true });
  const rzpInit = initializeRazorpaySDK();
  if (rzpInit.initialized) {
    console.log(
      `[Razorpay] Official Razorpay TEST Mode SDK initialized (key: ${rzpInit.keyId})`
    );
  }
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(
      `FarmDirect running in ${process.env.NODE_ENV || 'development'} mode at http://localhost:${PORT}`
    );
  });

  const gracefulShutdown = async (signal) => {
    console.log(`\nReceived ${signal}. Shutting down FarmDirect cleanly...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
};

startServer();
