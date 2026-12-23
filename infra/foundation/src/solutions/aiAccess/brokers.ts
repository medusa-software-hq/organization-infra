import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { cluster } from '../../platform/index.ts';
import { aiAccessNamespace } from './hosting.ts';

/** The project of the brokers' service accounts, which the bootstrap stack declares. */
const rootProjectId = 'ms-root-f69f2a6d';

/** The assistants whose brokers run in AI Access' namespace. */
const assistants = ['claude'];

// Lets each broker's pods, which run as the Kubernetes service account `broker-<assistant>`, act as
// the broker's own service account; bootstrap makes the provisioner an admin of each for this
for (const assistant of assistants) {
  new gcp.serviceaccount.IAMMember(`ai-broker-${assistant}-pods`, {
    serviceAccountId: `projects/${rootProjectId}/serviceAccounts/ai-broker-${assistant}@${rootProjectId}.iam.gserviceaccount.com`,
    role: 'roles/iam.workloadIdentityUser',
    member: pulumi.interpolate`serviceAccount:${cluster.workloadIdentityConfig.workloadPool}[${aiAccessNamespace}/broker-${assistant}]`,
  });
}
