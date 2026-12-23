import { organizationAdminsGroup } from '../../organization.ts';
import { hostSolutionAtHosts } from '../../platform/hosting.ts';
import { allowPastIap, internalDomain } from '../../platform/index.ts';
import { aiAccess, aiAccessProject, aiAccessProvisioner, aiAccessReader } from './project.ts';

/** The namespace AI Access runs in; only its provisioner deploys there. */
export const aiAccessNamespace = 'ai-access';

const managerHost = 'ai-access-manager';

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
  ['ai-assistant-broker', managerHost],
);

// The manager hands out the assistants' API keys, so only the organization's admins get to it
allowPastIap(
  managerHost,
  organizationAdminsGroup,
  `Host ${managerHost}`,
  `request.host == "${managerHost}.${internalDomain}"`,
);
