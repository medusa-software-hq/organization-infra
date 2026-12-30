import { hostSolution } from '../../platform/hosting.ts';
import { codefarmGen3, codefarmGen3Reader } from './base.ts';
import { codefarmGen3ProductionDeployer, codefarmGen3ProductionProject } from './environments.ts';

// Served at `<host>.codefarm-gen3.internal.medusa-labs.top`, like `app.`; `codefarm`'s CI deploys
// into the namespace as the environment's deployer
hostSolution(codefarmGen3.id, codefarmGen3Reader.email, [
  {
    name: 'production',
    projectId: codefarmGen3ProductionProject.projectId,
    deployer: codefarmGen3ProductionDeployer,
  },
]);
