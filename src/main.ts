import { createApplication } from './application';
import { loadConfig } from './config';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await createApplication(config, true);
  app.enableShutdownHooks();
  await app.listen(config.port, '0.0.0.0');
}

bootstrap().catch(() => {
  console.error('Unable to start Identity API. Check environment configuration and MySQL availability.');
  process.exitCode = 1;
});
