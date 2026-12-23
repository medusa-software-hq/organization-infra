import { hostSolutionAtHosts } from '../../platform/hosting.ts';
import { aiAccess, aiAccessProject, aiAccessProvisioner, aiAccessReader } from './project.ts';

hostSolutionAtHosts(
  aiAccess.id,
  aiAccessReader.email,
  {
    name: 'production',
    // The bootstrap stack trusts the brokers' pods by this name
    namespace: 'ai-access',
    projectId: aiAccessProject.projectId,
    deployer: aiAccessProvisioner,
  },
  // The assistants' brokers, public, and their manager, for people
  ['ai-assistant-broker', 'ai-access-manager'],
);
