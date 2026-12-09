import { hostSolution } from '../../platform/hosting.ts';
import { codefarm, codefarmReader } from './base.ts';
import { codefarmProductionProject, codefarmStagingProject } from './environments.ts';

// Served at `<host>.codefarm.internal.medusa.software`, and staging under `staging.`
hostSolution(codefarm.id, codefarmReader.email, [
  { name: 'staging', subdomain: 'staging', projectId: codefarmStagingProject.projectId },
  { name: 'production', projectId: codefarmProductionProject.projectId },
]);
