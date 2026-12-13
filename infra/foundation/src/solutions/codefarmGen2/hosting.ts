import { hostSolution } from '../../platform/hosting.ts';
import { codefarmGen2, codefarmGen2Reader } from './base.ts';
import { codefarmGen2ProductionProject } from './environments.ts';

// Served at `codefarm-gen2.internal.medusa.software` itself, and later at hosts under it, like
// `app.`; `codefarm`'s CI deploys into the namespace as the environment's `deployer@`, which the
// base stack declares
hostSolution(codefarmGen2.id, codefarmGen2Reader.email, [
  {
    name: 'production',
    servesDomain: true,
    projectId: codefarmGen2ProductionProject.projectId,
    deployer: 'deployer',
  },
]);
