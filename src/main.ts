import { createApplication } from './application';
import { loadConfig } from './config';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await createApplication(config, true);
  app.enableShutdownHooks();
  try {
    await app.listen(config.port, '0.0.0.0');
  } catch (error) {
    await app.close();
    throw error;
  }
}

bootstrap().catch(() => {
  console.error(
    'Unable to start Identity API. Check environment configuration and MySQL availability.',
  );
  process.exitCode = 1;
});
