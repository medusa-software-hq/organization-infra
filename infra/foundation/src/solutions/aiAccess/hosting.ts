import { hostSolutionAtHosts } from '../../platform/hosting.ts';
import { aiAccess, aiAccessProject, aiAccessProvisioner, aiAccessReader } from './project.ts';

/** The namespace AI Access runs in; only its provisioner deploys there. */
export const aiAccessNamespace = 'ai-access';

hostSolutionAtHosts(
  aiAccess.id,
  aiAccessReader.email,
  {
    name: 'production',
    namespace: aiAccessNamespace,
    projectId: aiAccessProject.projectId,
    deployer: aiAccessProvisioner,
  },
  // The assistants' brokers, public, and their manager, for people
  ['ai-assistant-broker', 'ai-access-manager'],
);
