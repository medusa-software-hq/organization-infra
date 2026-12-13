import { hostSolution } from '../../platform/hosting.ts';
import { codefarmGen2, codefarmGen2Reader } from './base.ts';
import { codefarmGen2ProductionDeployer, codefarmGen2ProductionProject } from './environments.ts';

// Served at `<host>.codefarm-gen2.internal.medusa.software`, like `app.`; `codefarm`'s CI deploys
// into the namespace as the environment's deployer
hostSolution(codefarmGen2.id, codefarmGen2Reader.email, [
  {
    name: 'production',
    projectId: codefarmGen2ProductionProject.projectId,
    deployer: codefarmGen2ProductionDeployer,
  },
]);
