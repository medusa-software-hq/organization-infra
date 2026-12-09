import { hostSolution } from '../../platform/hosting.ts';
import { codefarm } from './base.ts';
import { codefarmProductionProject, codefarmStagingProject } from './environments.ts';

// Served at `<host>.codefarm.internal.medusa.software`, and staging under `staging.`
hostSolution(codefarm.id, [
  { name: 'staging', subdomain: 'staging', projectId: codefarmStagingProject.projectId },
  { name: 'production', projectId: codefarmProductionProject.projectId },
]);
