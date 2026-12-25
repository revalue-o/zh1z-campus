import { buildFrontend } from '../frontend/scripts/build.mjs';

export async function runAllChecks() {
  await buildFrontend();
  await import('../tests/test-map.mjs');
  await import('../tests/test-football.mjs');
  await import('../tests/test-protocol.mjs');
  console.log('ALL CHECKS PASSED');
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('check.mjs')) {
  runAllChecks().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
