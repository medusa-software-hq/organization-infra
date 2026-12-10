import { hostSolution } from '../../platform/hosting.ts';
import { codefarm, codefarmReader } from './base.ts';
import { codefarmProductionProject, codefarmStagingProject } from './environments.ts';

// Served at `<host>.codefarm.internal.medusa.software`, and staging under `staging.`; each
// environment's worker runs tasks in sandboxes
const sandboxes = { manager: 'worker' };

hostSolution(codefarm.id, codefarmReader.email, [
  {
    name: 'staging',
    subdomain: 'staging',
    projectId: codefarmStagingProject.projectId,
    sandboxes,
  },
  { name: 'production', projectId: codefarmProductionProject.projectId, sandboxes },
]);
